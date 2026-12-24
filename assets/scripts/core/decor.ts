/**
 * 装饰层：购买、装备、加成聚合。
 * 由旧 web 版 js/decor.js 逐行迁移。装饰用爱心购买，同凹槽同时只能装备 1 件。
 */
import { D } from './data';
import type { DecorEffects, DecorItem, GameState } from './types';

type DecorBuyResult = { ok: boolean; reason?: string; decor?: DecorItem };
type DecorEquipResult = { ok: boolean; reason?: string; decor?: DecorItem; unequipped?: boolean };

/** 加成聚合结果的中性值 */
export function neutralEffects(): DecorEffects {
  return {
    moodMaxAdd: 0,       // 心情上限加成
    heartRateMul: 1,     // 爱心产出倍率
    satietyDecayMul: 1,  // 饱食衰减倍率（<1 更耐饿）
    playMoodAdd: 0,      // 玩耍额外心情
    feedSatietyMul: 1,   // 喂食饱食倍率
    bondGainAdd: 0       // 每次互动额外亲密度
  };
}

const KEY_MAP: { [stat: string]: keyof DecorEffects } = {
  moodMax: 'moodMaxAdd',
  heartRate: 'heartRateMul',
  satietyDecay: 'satietyDecayMul',
  playMood: 'playMoodAdd',
  feedSatiety: 'feedSatietyMul',
  bondGain: 'bondGainAdd'
};

export function decorById(decorID: string): DecorItem | null {
  for (let i = 0; i < D.decor_items.length; i++) {
    if (D.decor_items[i].decorID === decorID) return D.decor_items[i];
  }
  return null;
}

export function bySlot(slot: string): DecorItem[] {
  return D.decor_items.filter(function (d) { return d.slot === slot; });
}

export function owned(state: GameState, decorID: string): boolean {
  return Array.isArray(state.decorOwned) && state.decorOwned.indexOf(decorID) !== -1;
}

export function isEquipped(state: GameState, decorID: string): boolean {
  const slots = state.decorEquipped || {};
  return D.config.DECOR_SLOTS.some(function (slot) { return slots[slot] === decorID; });
}

/** 把已装备装饰的 effects 聚合成一个系数对象 */
export function effects(state: GameState): DecorEffects {
  const out = neutralEffects();
  const slots = state.decorEquipped || {};
  D.config.DECOR_SLOTS.forEach(function (slot) {
    const id = slots[slot];
    if (!id) return;
    const decor = decorById(id);
    if (!decor || !Array.isArray(decor.effects)) return;
    decor.effects.forEach(function (effect) {
      const key = KEY_MAP[effect.stat];
      if (!key) return;
      if (effect.mul != null) out[key] *= Number(effect.mul);
      if (effect.add != null) out[key] += Number(effect.add);
    });
  });
  return out;
}

/**
 * 购买装饰（爱心）。
 * reason: missing / owned / hearts
 */
export function buy(state: GameState, decorID: string): DecorBuyResult {
  const decor = decorById(decorID);
  if (!decor) return { ok: false, reason: 'missing' };
  if (owned(state, decorID)) return { ok: false, reason: 'owned', decor: decor };

  const price = Math.max(0, Number(decor.price) || 0);
  if ((state.hearts || 0) < price) return { ok: false, reason: 'hearts', decor: decor };

  state.hearts -= price;
  if (!Array.isArray(state.decorOwned)) state.decorOwned = [];
  state.decorOwned.push(decorID);
  // 买到手先放回仓库，玩家点「使用」才装上——避免误点覆盖已装备的
  return { ok: true, decor: decor };
}

/**
 * 装备 / 卸下。同凹槽自动替换。
 */
export function equip(state: GameState, decorID: string): DecorEquipResult {
  const decor = decorById(decorID);
  if (!decor) return { ok: false, reason: 'missing' };
  if (!owned(state, decorID)) return { ok: false, reason: 'notowned', decor: decor };

  if (!state.decorEquipped) state.decorEquipped = { floor: null, wall: null, toy: null };

  if (state.decorEquipped[decor.slot] === decorID) {
    state.decorEquipped[decor.slot] = null;
    return { ok: true, decor: decor, unequipped: true };
  }

  state.decorEquipped[decor.slot] = decorID;
  return { ok: true, decor: decor, unequipped: false };
}

/** 已装备列表（带凹槽信息） */
export function equippedList(state: GameState): Array<{ slot: string; decor: DecorItem }> {
  const list: Array<{ slot: string; decor: DecorItem }> = [];
  const slots = state.decorEquipped || {};
  D.config.DECOR_SLOTS.forEach(function (slot) {
    const id = slots[slot];
    if (!id) return;
    const decor = decorById(id);
    if (decor) list.push({ slot: slot, decor: decor });
  });
  return list;
}

export function equippedIn(state: GameState, slot: string): DecorItem | null {
  const id = (state.decorEquipped || {})[slot];
  return id ? decorById(id) : null;
}

/**
 * 当前装备的背景（没有则返回 null）。
 * 背景不是摆件，阶段 3 的 UI 拿它单独渲染成猫卡底下的一张图。
 */
export function background(state: GameState): DecorItem | null {
  const slot = D.config.BACKGROUND_SLOT || 'bg';
  return equippedIn(state, slot);
}

/** 背景资源 key：优先用装饰自带的 artKey，缺省等于 decorID */
export function backgroundKey(state: GameState): string | null {
  const decor = background(state);
  if (!decor) return D.config.BACKGROUND_DEFAULT || null;
  return decor.artKey || decor.decorID;
}

export const Decor = {
  SLOTS: D.config.DECOR_SLOTS,
  BACKGROUND_SLOT: D.config.BACKGROUND_SLOT || 'bg',
  decorById: decorById,
  bySlot: bySlot,
  owned: owned,
  isEquipped: isEquipped,
  effects: effects,
  neutralEffects: neutralEffects,
  buy: buy,
  equip: equip,
  equippedList: equippedList,
  equippedIn: equippedIn,
  background: background,
  backgroundKey: backgroundKey
};
