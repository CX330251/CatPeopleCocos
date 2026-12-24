/**
 * 养成层：猫咪状态模型、衰减补算、交互动作、爱心结算。
 * 由旧 web 版 js/pet.js 逐行迁移。所有函数以 state 为第一参，可在 Node 中单独测试。
 *
 * 核心约定：
 *  - 状态衰减用「锚点时间戳 + 一次性补算」，与 stamina.ts 同一套思路
 *  - 交互动作先扣物品、再结算效果，任一步失败都不留副作用
 *  - 爱心是所有交互的统一产出，装饰的 heartRate 加成在这里生效
 */
import { D } from './data';
import { effects as decorEffects } from './decor';
import { spend as staminaSpend } from './stamina';
import { defaultPet } from '../platform/state';
import type { CatDef, DecorEffects, GameState, PetState, StatKey, StoreItem } from './types';

const CFG = D.config;

export interface ActionDef {
  id: string;
  label: string;
  icon: string;
  kind: 'free' | 'item';
  type?: string;
  mood?: number;
  hearts?: number;
  bond?: number;
  cooldown?: number;
  stamina?: number;
}

export type ActResult = {
  ok: boolean;
  reason?: string;
  hearts?: number;
  bond?: number;
  text?: string;
  item?: StoreItem;
  ms?: number;
};

/* ------------------------------ 基础查询 ------------------------------ */

export function nameOf(catID: string | null): string {
  const cat = catById(catID);
  return cat ? cat.name : '猫猫';
}

export function catById(catID: string | null): CatDef | null {
  for (let i = 0; i < D.cats_home.length; i++) {
    if (D.cats_home[i].catID === catID) return D.cats_home[i];
  }
  return null;
}

export function itemById(itemID: string): StoreItem | null {
  for (let i = 0; i < D.store_items.length; i++) {
    if (D.store_items[i].itemID === itemID) return D.store_items[i];
  }
  return null;
}

function effects(state: GameState): DecorEffects {
  return decorEffects(state);
}

/** 取当前猫咪的状态对象；不存在则补一份默认并返回 */
export function petOf(state: GameState, catID?: string | null): PetState | null {
  const id = catID || state.activeCat || (state.unlockedCats || [])[0];
  if (!id) return null;
  if (!state.pets) state.pets = {};
  if (!state.pets[id]) state.pets[id] = defaultPet(Date.now());
  return state.pets[id];
}

export function maxOf(state: GameState, key: StatKey): number {
  const base = CFG.STAT_MAX[key] || 100;
  if (key === 'mood') return base + effects(state).moodMaxAdd;
  return base;
}

export function isSick(pet: PetState | null, now?: number): boolean {
  return !!(pet && pet.sickUntil && pet.sickUntil > (now || Date.now()));
}

export function bondLevel(pet: PetState | null): number {
  if (!pet) return 0;
  return Math.min(CFG.BOND_MAX_LEVEL, Math.floor(pet.bond / CFG.BOND_PER_LEVEL));
}

export function bondProgress(pet: PetState | null): number {
  if (!pet) return 0;
  return pet.bond % CFG.BOND_PER_LEVEL;
}

/* ------------------------------ 衰减补算 ------------------------------ */

/**
 * 状态值从 value 掉到低于 min 之前，还能维持达标的毫秒数。
 * 值在 t 时刻为 value - floor(t / decayMs)，
 * 它 >= min 的充要条件是 floor(t / decayMs) <= value - min，
 * 即 t < (value - min + 1) * decayMs。
 */
function contentSpan(value: number, min: number, decayMs: number): number {
  if (value < min) return 0;
  return (value - min + 1) * decayMs;
}

export interface SyncResult {
  changed: boolean;
  hearts: number;
  sick: boolean;
}

/**
 * 按真实时间补齐猫咪状态的衰减，并结算挂机爱心。
 */
export function sync(state: GameState, now?: number): SyncResult {
  const t = now || Date.now();
  const result: SyncResult = { changed: false, hearts: 0, sick: false };
  if (!state.pets) return result;

  const eff = effects(state);
  let heartsGain = 0;

  Object.keys(state.pets).forEach(function (catID) {
    const pet = state.pets[catID];
    if (!pet) return;

    // 上限可能因装饰变更而降低，先夹一次，保证任何路径都不留越界值
    const moodCap = maxOf(state, 'mood');
    if (pet.mood > moodCap) { pet.mood = moodCap; result.changed = true; }
    if (pet.health > CFG.STAT_MAX.health) { pet.health = CFG.STAT_MAX.health; result.changed = true; }
    if (pet.satiety > CFG.STAT_MAX.satiety) { pet.satiety = CFG.STAT_MAX.satiety; result.changed = true; }

    if (!Number.isFinite(pet.statsLastTick) || pet.statsLastTick > t) {
      pet.statsLastTick = t;
      pet.lastHeartTick = t;
      return;
    }

    const elapsed = t - pet.statsLastTick;
    if (elapsed <= 0) return;

    // 记录衰减前的值：挂机爱心要按「这段区间内还能维持多久达标」来算
    const startSatiety = pet.satiety;
    const startMood = pet.mood;

    const satietyDecayMs = CFG.STAT_DECAY_MS.satiety / (eff.satietyDecayMul || 1);

    /* --- 衰减（余数累加，避免每秒 tick 时不足一周期的差额被丢弃）--- */
    // 之前直接 floor(elapsed / decayMs) 后把锚点推到 now，
    // 每秒 tick 时 elapsed 恒为 1s < 120s，衰减永远不生效。
    if (!pet.decayAcc || typeof pet.decayAcc !== 'object') {
      pet.decayAcc = { satiety: 0, mood: 0, health: 0 };
    }
    const acc = pet.decayAcc;
    const statKeys: StatKey[] = ['satiety', 'mood', 'health'];
    statKeys.forEach(function (key) {
      const n = Number(acc[key]);
      acc[key] = Number.isFinite(n) && n >= 0 ? n : 0;
    });

    // 饱食
    acc.satiety += elapsed;
    const satietyLoss = Math.floor(acc.satiety / satietyDecayMs);
    if (satietyLoss > 0) {
      acc.satiety -= satietyLoss * satietyDecayMs;
      const before = pet.satiety;
      pet.satiety = Math.max(0, pet.satiety - satietyLoss);
      if (pet.satiety !== before) result.changed = true;
    }

    // 心情
    acc.mood += elapsed;
    const moodLoss = Math.floor(acc.mood / CFG.STAT_DECAY_MS.mood);
    if (moodLoss > 0) {
      acc.mood -= moodLoss * CFG.STAT_DECAY_MS.mood;
      const moodMax = maxOf(state, 'mood');
      const before = pet.mood;
      pet.mood = Math.max(0, Math.min(moodMax, pet.mood - moodLoss));
      if (pet.mood !== before) result.changed = true;
    }

    // 健康只在饱食过低时掉；不满足条件时清空计时，避免"攒着"突然掉
    if (pet.satiety < CFG.HEALTH_DECAY_SATIETY) {
      acc.health += elapsed;
      const healthLoss = Math.floor(acc.health / CFG.STAT_DECAY_MS.health);
      if (healthLoss > 0) {
        acc.health -= healthLoss * CFG.STAT_DECAY_MS.health;
        const before = pet.health;
        pet.health = Math.max(0, pet.health - healthLoss);
        if (pet.health !== before) result.changed = true;
      }
    } else {
      acc.health = 0;
    }

    pet.statsLastTick = t;

    /* --- 疾病判定 --- */
    if (pet.satiety < CFG.SICK_SATIETY) {
      if (!pet.lowSatietySince) pet.lowSatietySince = t;
    } else {
      pet.lowSatietySince = 0;
    }
    const immune = pet.immuneUntil && pet.immuneUntil > t;
    // 只在活跃补算时判定：离线期间不掷骰子，避免「关掉页面回来就生病」的惩罚感
    const activeWindow = elapsed <= CFG.SICK_ACTIVE_WINDOW_MS;
    if (activeWindow && !isSick(pet, t) && !immune && pet.lowSatietySince &&
        t - pet.lowSatietySince >= CFG.SICK_AFTER_MS) {
      // 判定一次后重置计时，避免每次 tick 都掷骰子
      pet.lowSatietySince = t;
      if (Math.random() < CFG.SICK_CHANCE) {
        pet.sickUntil = t + CFG.SICK_DURATION_MS;
        pet.mood = Math.min(pet.mood, 40);
        result.sick = true;
      }
    }
    if (pet.sickUntil && pet.sickUntil <= t) {
      pet.sickUntil = 0;
      result.changed = true;
    }

    /* --- 挂机爱心 --- */
    // 用「累积达标时长」而不是「区间差值」来结算，这样在线逐秒 tick 与
    // 离线一次性补算走的是同一条路径，不会出现锚点被反复重置的问题。
    // pet.heartProgress 记录已累积的达标毫秒数，满一轮就发一次爱心。
    if (typeof pet.heartProgress !== 'number' || pet.heartProgress < 0) pet.heartProgress = 0;

    const satietySpan = contentSpan(startSatiety, CFG.HEART_TICK_MIN_SATIETY, satietyDecayMs);
    const moodSpan = contentSpan(startMood, CFG.HEART_TICK_MIN_MOOD, CFG.STAT_DECAY_MS.mood);
    const contentedMs = Math.min(elapsed, satietySpan, moodSpan);

    if (contentedMs > 0) {
      pet.heartProgress += contentedMs;
      const ticks = Math.floor(pet.heartProgress / CFG.HEART_TICK_MS);
      if (ticks > 0) {
        heartsGain += ticks * CFG.HEART_TICK_AMOUNT;
        pet.heartProgress -= ticks * CFG.HEART_TICK_MS;
        result.changed = true;
      }
    }
  });

  if (heartsGain > 0) {
    const gain = Math.floor(heartsGain * eff.heartRateMul);
    state.hearts = (state.hearts || 0) + gain;
    result.hearts = gain;
  }
  return result;
}

/* ------------------------------ 爱心与加成系数 ------------------------------ */

/** 当前状态下的爱心产出系数（0.3 ~ 2.0） */
export function heartMultiplier(state: GameState, catID?: string | null, now?: number): number {
  const pet = petOf(state, catID);
  if (!pet) return 1;
  const eff = effects(state);
  let mul = 1;

  if (pet.mood >= CFG.HEART_MOOD_HIGH) mul *= CFG.HEART_MUL_GOOD;
  else if (pet.mood <= CFG.HEART_MOOD_LOW) mul *= CFG.HEART_MUL_BAD;

  if (pet.satiety < CFG.HEART_SATIETY_LOW) mul *= CFG.HEART_MUL_BAD;
  if (pet.health < CFG.HEALTH_WEAK) mul *= CFG.HEART_MUL_WEAK_HEALTH;
  if (isSick(pet, now)) mul *= CFG.HEART_MUL_SICK;

  mul *= (1 + CFG.BOND_BONUS_PER_LEVEL * bondLevel(pet));
  mul *= eff.heartRateMul;

  return Math.max(0.3, Math.min(2, mul));
}

/* ------------------------------ 动作定义 ------------------------------ */

export const ACTIONS: { [id: string]: ActionDef } = {
  pet:   { id: 'pet',   label: '摸摸', icon: '🤚', kind: 'free',
           mood: 3, hearts: 2, bond: 1, cooldown: CFG.ACT_COOLDOWN_MS.pet },
  brush: { id: 'brush', label: '梳毛', icon: '🪮', kind: 'free',
           mood: 1, hearts: 1, bond: 0, cooldown: CFG.ACT_COOLDOWN_MS.brush },
  feed:  { id: 'feed',  label: '喂食', icon: '🥣', kind: 'item', type: 'food' },
  play:  { id: 'play',  label: '玩耍', icon: '🧶', kind: 'item', type: 'toy',
           stamina: CFG.PLAY_COST_STAMINA },
  heal:  { id: 'heal',  label: '治疗', icon: '💊', kind: 'item', type: 'medicine' }
};

export function actionById(actionId: string): ActionDef | null {
  return ACTIONS[actionId] || null;
}

export function actions(): ActionDef[] {
  return Object.keys(ACTIONS).map(function (key) { return ACTIONS[key]; });
}

/** 某类消耗品在背包里还有几个 */
export function ownedCount(state: GameState, itemID: string): number {
  return Math.max(0, Number((state.inventory || {})[itemID]) || 0);
}

export function usableItems(state: GameState, actionId: string): StoreItem[] {
  const action = ACTIONS[actionId];
  if (!action || action.kind !== 'item') return [];
  return D.store_items.filter(function (item) {
    return item.type === action.type && ownedCount(state, item.itemID) > 0;
  });
}

/** 冷却剩余毫秒 */
export function cooldownLeft(state: GameState, actionId: string, now?: number): number {
  const t = now || Date.now();
  const action = ACTIONS[actionId];
  if (!action || !action.cooldown) return 0;
  const last = Number((state.cooldowns || {})[actionId]) || 0;
  return Math.max(0, last + action.cooldown - t);
}

/* ------------------------------ 执行动作 ------------------------------ */

function clampAll(state: GameState, pet: PetState): void {
  pet.satiety = Math.max(0, Math.min(maxOf(state, 'satiety'), pet.satiety));
  pet.mood = Math.max(0, Math.min(maxOf(state, 'mood'), pet.mood));
  pet.health = Math.max(0, Math.min(maxOf(state, 'health'), pet.health));
}

function addHearts(state: GameState, base: number, mul: number): number {
  const gain = Math.max(1, Math.round(base * mul));
  state.hearts = (state.hearts || 0) + gain;
  return gain;
}

/**
 * 执行一次交互。
 * actionId: pet / brush / feed / play / heal；itemId 对 feed / play / heal 必填
 */
export function act(state: GameState, actionId: string, itemId?: string | null, now?: number): ActResult {
  const t = now || Date.now();
  const action = ACTIONS[actionId];
  if (!action) return { ok: false, reason: 'unknown' };

  const pet = petOf(state, state.activeCat);
  if (!pet) return { ok: false, reason: 'nocat' };

  sync(state, t);

  const eff = effects(state);

  /* --- 免费动作 --- */
  if (action.kind === 'free') {
    if (cooldownLeft(state, actionId, t) > 0) {
      return { ok: false, reason: 'cooldown', ms: cooldownLeft(state, actionId, t) };
    }
    pet.mood = Math.min(maxOf(state, 'mood'), pet.mood + (action.mood || 0));
    pet.bond += (action.bond || 0) + eff.bondGainAdd;
    clampAll(state, pet);
    if (!state.cooldowns) state.cooldowns = {};
    state.cooldowns[actionId] = t;
    const hearts = addHearts(state, action.hearts || 0, heartMultiplier(state, state.activeCat, t));
    return {
      ok: true, hearts: hearts, bond: (action.bond || 0) + eff.bondGainAdd,
      text: nameOf(state.activeCat) + ' 被你' + action.label + '了一下，很享受'
    };
  }

  /* --- 物品动作 --- */
  if (!itemId) return { ok: false, reason: 'noitem' };
  const item = itemById(itemId);
  if (!item) return { ok: false, reason: 'noitem' };
  if (item.type !== action.type) return { ok: false, reason: 'wrongtype' };
  if (ownedCount(state, itemId) <= 0) return { ok: false, reason: 'empty', item: item };

  // 玩耍可能消耗体力，先校验再扣物品，避免扣了物品却动不了
  if (action.stamina && action.stamina > 0) {
    if (!staminaSpend(state, action.stamina, t)) {
      return { ok: false, reason: 'stamina', item: item };
    }
  }

  // 扣物品
  state.inventory[itemId] = ownedCount(state, itemId) - 1;
  if (state.inventory[itemId] <= 0) delete state.inventory[itemId];

  // 结算效果
  (item.effects || []).forEach(function (effect) {
    let add = Number(effect.add) || 0;
    if (effect.stat === 'satiety') add = Math.round(add * eff.feedSatietyMul);
    if (effect.stat === 'mood') add += eff.playMoodAdd;
    if (!(effect.stat in pet)) return;
    const key = effect.stat as keyof PetState;
    const cur = pet[key];
    if (typeof cur === 'number') {
      (pet as unknown as { [k: string]: number })[key] = cur + add;
    }
  });

  if (item.cure) pet.sickUntil = 0;
  if (item.immuneMs) pet.immuneUntil = t + item.immuneMs;

  const bondGain = (Number(item.bond) || 0) + eff.bondGainAdd;
  pet.bond += bondGain;
  clampAll(state, pet);

  const hearts = addHearts(state, Number(item.hearts) || 1, heartMultiplier(state, state.activeCat, t));

  return {
    ok: true,
    hearts: hearts,
    bond: bondGain,
    item: item,
    text: nameOf(state.activeCat) + ' 用掉了「' + item.name + '」'
  };
}

/* ------------------------------ 状态文案 ------------------------------ */

/** 一句话描述当前猫咪状态，用于主页气泡 */
export function statusText(state: GameState, now?: number): string {
  const t = now || Date.now();
  const pet = petOf(state, state.activeCat);
  if (!pet) return '还没有猫咪';
  if (isSick(pet, t)) return '不太舒服…喂点药吧';
  if (pet.satiety < CFG.SICK_SATIETY) return '肚子好饿，快喂点东西';
  if (pet.satiety < 50) return '有点饿了';
  if (pet.mood <= CFG.HEART_MOOD_LOW) return '有点无聊，陪我玩会儿';
  if (pet.mood >= CFG.EXPR_HAPPY_MOOD) return '心情超好！';
  if (pet.mood >= CFG.HEART_MOOD_HIGH) return '心情不错~';
  return '喵~ 今天也要努力打工哦';
}

export function expression(state: GameState, now?: number): string {
  const t = now || Date.now();
  const pet = petOf(state, state.activeCat);
  if (!pet) return 'idle';
  if (isSick(pet, t)) return 'sick';
  if (pet.satiety < CFG.SICK_SATIETY) return 'hungry';
  if (pet.mood >= CFG.EXPR_HAPPY_MOOD) return 'happy';
  return 'idle';
}

export const Pet = {
  ACTIONS: ACTIONS,
  actions: actions,
  actionById: actionById,
  catById: catById,
  nameOf: nameOf,
  itemById: itemById,
  petOf: petOf,
  maxOf: maxOf,
  sync: sync,
  isSick: isSick,
  bondLevel: bondLevel,
  bondProgress: bondProgress,
  heartMultiplier: heartMultiplier,
  ownedCount: ownedCount,
  usableItems: usableItems,
  cooldownLeft: cooldownLeft,
  act: act,
  statusText: statusText,
  expression: expression
};
