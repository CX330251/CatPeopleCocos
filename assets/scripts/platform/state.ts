/**
 * 状态与存档层：负责默认状态、存档读写与存档校验。
 * 由旧 web 版 js/state.js 逐函数迁移；存储改为通过 platform/storage.ts 注入。
 * 不依赖浏览器环境（无 DOM），便于单独测试。
 *
 * v3 新增：hearts / pets / wardrobe / decorOwned / decorEquipped / cooldowns / activeCat
 * v4 新增：decorEquipped 增加 bg 凹槽（猫咪房间背景），旧存档自动补 null
 */
import { D } from '../core/data';
import { getStorage } from './storage';
import type {
  BoardPiece,
  DecorItem,
  GameState as GameStateData,
  Order,
  PetState,
  StatKey,
  WordEntry
} from '../core/types';

export const KEY = 'catPeople.save.v1';
const BOARD_SIZE = D.config.BOARD_COLS * D.config.BOARD_ROWS;
const COUNTER_KEY = 'catPeople.uid.v1';
export const VERSION = 4;

type AnyRecord = { [key: string]: any };
type Slots = { [slot: string]: string | null };
type CountMap = { [id: string]: number };

let current: GameStateData | null = null;

/** 凹槽空值模板：从 config 派生，新增凹槽时这里自动跟上 */
function emptySlots(): Slots {
  const out: Slots = {};
  D.config.DECOR_SLOTS.forEach(function (slot) { out[slot] = null; });
  return out;
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export function defaultPet(now: number): PetState {
  return {
    satiety: 80,
    mood: 80,
    health: 100,
    bond: 0,
    statsLastTick: now,
    lowSatietySince: 0,
    sickUntil: 0,
    immuneUntil: 0,
    lastHeartTick: now,
    heartProgress: 0,
    decayAcc: { satiety: 0, mood: 0, health: 0 }
  };
}

export function defaultState(): GameStateData {
  const now = Date.now();
  const firstCat = D.cats_home.filter(function (cat) { return !cat.price; })[0];
  const pets: { [catID: string]: PetState } = {};
  D.cats_home.forEach(function (cat) {
    if (!cat.price) pets[cat.catID] = defaultPet(now);
  });

  return {
    version: VERSION,
    coins: 0,
    credit: 0,
    hearts: 0,
    stamina: D.config.STAMINA_MAX,
    staminaLastTick: now,
    wordlist: clone(D.wordlist),
    wordlistSource: 'default',
    board: new Array<BoardPiece | null>(BOARD_SIZE).fill(null),
    orders: [],
    orderSeq: 0,
    inventory: {},
    wardrobe: {},
    decorOwned: [],
    decorEquipped: emptySlots(),
    cooldowns: {},
    unlockedCats: D.cats_home.filter(function (cat) {
      return !cat.price;
    }).map(function (cat) { return cat.catID; }),
    activeCat: firstCat ? firstCat.catID : null,
    pets: pets
  };
}

function toInt(value: any, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

function toNum(value: any, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampStat(value: number, key: StatKey): number {
  const max = D.config.STAT_MAX[key] || 100;
  return Math.max(0, Math.min(max, toInt(value, 0)));
}

function normalizeWordlist(raw: any): WordEntry[] {
  if (!Array.isArray(raw) || !raw.length) return clone(D.wordlist);
  const words: WordEntry[] = [];
  raw.forEach(function (item: any, index: number) {
    if (!item || typeof item !== 'object') return;
    const zh = String(item.zh == null ? '' : item.zh).trim();
    const en = String(item.en == null ? '' : item.en).trim();
    if (!zh || !en) return;
    let weight = Number(item.weight);
    if (!Number.isFinite(weight) || weight <= 0) weight = 1;
    words.push({
      id: item.id ? String(item.id) : 'w' + (index + 1),
      zh: zh,
      en: en,
      weight: weight
    });
  });
  return words.length ? words : clone(D.wordlist);
}

function normalizeOrder(raw: any): Order | null {
  if (!raw || typeof raw !== 'object') return null;
  const mergeNeeded = toInt(raw.mergeNeeded, 0);
  if (mergeNeeded <= 0) return null;
  return {
    uid: raw.uid ? String(raw.uid) : 'order_' + Math.random().toString(36).slice(2, 8),
    orderID: raw.orderID ? String(raw.orderID) : '???',
    mergeNeeded: mergeNeeded,
    progress: Math.max(0, Math.min(mergeNeeded, toInt(raw.progress, 0))),
    coinsReward: toInt(raw.coinsReward, 0),
    creditReward: toInt(raw.creditReward, 0),
    tiliCost: toInt(raw.tiliCost, 0)
  };
}

function normalizeBoard(raw: any, wordlist: WordEntry[]): (BoardPiece | null)[] {
  const validIds: { [id: string]: boolean } = {};
  wordlist.forEach(function (w) { validIds[w.id] = true; });
  const board = new Array<BoardPiece | null>(BOARD_SIZE).fill(null);
  if (!Array.isArray(raw)) return board;
  for (let i = 0; i < BOARD_SIZE; i++) {
    const piece = raw[i];
    if (!piece || typeof piece !== 'object') continue;
    const lang: 'zh' | 'en' | null = piece.lang === 'en' ? 'en' : (piece.lang === 'zh' ? 'zh' : null);
    if (!lang || !validIds[piece.wordId]) continue;
    board[i] = {
      wordId: String(piece.wordId),
      lang: lang,
      uid: piece.uid ? String(piece.uid) : 'p_' + i
    };
  }
  return board;
}

/** 只保留设计表里存在、且 count > 0 的条目 */
function normalizeCountMap(raw: any, knownIds: string[], cap: number): CountMap {
  const out: CountMap = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach(function (id) {
    if (knownIds.indexOf(id) === -1) return;
    const count = toInt(raw[id], 0);
    if (count > 0) out[id] = Math.min(cap, count);
  });
  return out;
}

// 达到上限的进度条没有意义，夹在配置值内即可
const CFG_TICK_MS = D.config.HEART_TICK_MS || 180000;

function normalizeDecayAcc(raw: any): PetState['decayAcc'] {
  const out = { satiety: 0, mood: 0, health: 0 };
  if (!raw || typeof raw !== 'object') return out;
  const keys: StatKey[] = ['satiety', 'mood', 'health'];
  keys.forEach(function (key) {
    const value = toNum(raw[key], 0);
    // 夹在一个周期内，脏数据不会导致一次补扣一大堆
    const cap = (D.config.STAT_DECAY_MS && D.config.STAT_DECAY_MS[key]) || 60000;
    out[key] = Math.max(0, Math.min(cap, value));
  });
  return out;
}

function normalizePet(raw: any, now: number): PetState {
  const base = defaultPet(now);
  if (!raw || typeof raw !== 'object') return base;
  return {
    satiety: clampStat(toNum(raw.satiety, base.satiety), 'satiety'),
    mood: clampStat(toNum(raw.mood, base.mood), 'mood'),
    health: clampStat(toNum(raw.health, base.health), 'health'),
    bond: Math.max(0, toInt(raw.bond, 0)),
    statsLastTick: Number.isFinite(Number(raw.statsLastTick)) ? Number(raw.statsLastTick) : now,
    lowSatietySince: Math.max(0, toNum(raw.lowSatietySince, 0)),
    sickUntil: Math.max(0, toNum(raw.sickUntil, 0)),
    immuneUntil: Math.max(0, toNum(raw.immuneUntil, 0)),
    lastHeartTick: Math.max(0, toNum(raw.lastHeartTick, now)),
    heartProgress: Math.max(0, Math.min(CFG_TICK_MS, toNum(raw.heartProgress, 0))),
    decayAcc: normalizeDecayAcc(raw.decayAcc)
  };
}

function normalizePets(raw: any, unlockedCats: string[], now: number): { [catID: string]: PetState } {
  const pets: { [catID: string]: PetState } = {};
  const src = raw && typeof raw === 'object' ? raw : {};
  // 只为已解锁的猫建立状态；已解锁但缺状态的猫补一份默认
  unlockedCats.forEach(function (catID) {
    pets[catID] = normalizePet(src[catID], now);
  });
  return pets;
}

function normalizeUnlockedCats(raw: any): string[] {
  // 旧版存档使用 C001-C004，迁移到设计表里的 001-004
  const LEGACY_IDS: { [id: string]: string } = { C001: '001', C002: '002', C003: '003', C004: '004' };
  const known: { [id: string]: boolean } = {};
  const added: { [id: string]: boolean } = {};
  const list: string[] = [];
  D.cats_home.forEach(function (cat) { known[cat.catID] = true; });

  if (Array.isArray(raw)) {
    raw.forEach(function (value) {
      let catID = String(value);
      if (LEGACY_IDS[catID]) catID = LEGACY_IDS[catID];
      if (!known[catID] || added[catID]) return;
      added[catID] = true;
      list.push(catID);
    });
  }

  // 免费猫始终自动入住
  D.cats_home.forEach(function (cat) {
    if (!cat.price && !added[cat.catID]) {
      added[cat.catID] = true;
      list.push(cat.catID);
    }
  });

  return list;
}

function normalizeDecorEquipped(raw: any): Slots {
  // v4：凹槽模板改为从 config 派生，旧存档缺 bg 时自动补 null
  const out = emptySlots();
  if (!raw || typeof raw !== 'object') return out;
  D.config.DECOR_SLOTS.forEach(function (slot) {
    const id = raw[slot];
    if (!id) return;
    const decor = findDecor(String(id));
    if (decor && decor.slot === slot) out[slot] = decor.decorID;
  });
  return out;
}

function findDecor(decorID: string): DecorItem | null {
  for (let i = 0; i < D.decor_items.length; i++) {
    if (D.decor_items[i].decorID === decorID) return D.decor_items[i];
  }
  return null;
}

function normalizeDecorOwned(raw: any, equipped: Slots): string[] {
  const known = D.decor_items.map(function (d) { return d.decorID; });
  const list: string[] = [];
  if (Array.isArray(raw)) {
    raw.forEach(function (value) {
      const id = String(value);
      if (known.indexOf(id) === -1 || list.indexOf(id) !== -1) return;
      list.push(id);
    });
  }
  // 已装备的一定要算已拥有，避免脏存档导致装备丢失
  D.config.DECOR_SLOTS.forEach(function (slot) {
    const id = equipped[slot];
    if (id && list.indexOf(id) === -1) list.push(id);
  });
  return list;
}

function normalizeCooldowns(raw: any): { [action: string]: number } {
  const out: { [action: string]: number } = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach(function (key) {
    const value = toNum(raw[key], 0);
    if (value > 0) out[key] = value;
  });
  return out;
}

export function normalize(raw: any): GameStateData {
  const def = defaultState();
  if (!raw || typeof raw !== 'object') return def;

  const now = Date.now();
  const unlockedCats = normalizeUnlockedCats(raw.unlockedCats);
  const decorEquipped = normalizeDecorEquipped(raw.decorEquipped);

  const state: GameStateData = {
    version: VERSION,
    coins: Math.max(0, toInt(raw.coins, 0)),
    credit: Math.max(0, toInt(raw.credit, 0)),
    hearts: Math.max(0, toInt(raw.hearts, 0)),
    stamina: Math.max(0, Math.min(D.config.STAMINA_MAX, toInt(raw.stamina, D.config.STAMINA_MAX))),
    staminaLastTick: Number.isFinite(Number(raw.staminaLastTick)) ? Number(raw.staminaLastTick) : now,
    wordlist: normalizeWordlist(raw.wordlist),
    wordlistSource: raw.wordlistSource === 'custom' ? 'custom' : 'default',
    board: [],
    orders: [],
    orderSeq: Math.max(0, toInt(raw.orderSeq, 0)),
    inventory: normalizeCountMap(raw.inventory, D.store_items.map(function (i) { return i.itemID; }), 9999),
    wardrobe: normalizeCountMap(raw.wardrobe, D.store_items.map(function (i) { return i.itemID; }), 9999),
    decorOwned: normalizeDecorOwned(raw.decorOwned, decorEquipped),
    decorEquipped: decorEquipped,
    cooldowns: normalizeCooldowns(raw.cooldowns),
    unlockedCats: unlockedCats,
    activeCat: null,
    pets: {}
  };

  // v2 → v3：老存档的永久品（衣服）混在 inventory 里，迁移到 wardrobe
  // 只在真正来自 v2 及更早的存档上执行，v3/v4 存档不再重跑
  if (toInt(raw.version, 0) < 3) {
    D.store_items.forEach(function (item) {
      if (item.consumable) return;
      const legacyCount = toInt(state.inventory[item.itemID], 0);
      if (legacyCount > 0) {
        state.wardrobe[item.itemID] = (state.wardrobe[item.itemID] || 0) + legacyCount;
        delete state.inventory[item.itemID];
      }
    });
  }

  // 老存档没有 pets：为已解锁猫补默认状态
  state.pets = normalizePets(raw.pets, unlockedCats, now);

  // activeCat 必须是已解锁的猫
  const wanted = raw.activeCat ? String(raw.activeCat) : null;
  if (wanted && unlockedCats.indexOf(wanted) !== -1) {
    state.activeCat = wanted;
  } else {
    state.activeCat = unlockedCats[0] || null;
  }

  state.board = normalizeBoard(raw.board, state.wordlist);

  if (Array.isArray(raw.orders)) {
    raw.orders.forEach(function (item: any) {
      const order = normalizeOrder(item);
      if (order && state.orders.length < D.config.ORDERS_VISIBLE) state.orders.push(order);
    });
  }

  return state;
}

export function load(): GameStateData {
  try {
    const raw = getStorage().getItem(KEY);
    current = normalize(raw ? JSON.parse(raw) : null);
  } catch (err) {
    current = defaultState();
  }
  return current;
}

export function save(): void {
  if (!current) return;
  try {
    getStorage().setItem(KEY, JSON.stringify(current));
  } catch (err) {
    /* 隐私模式等场景下无法写入，游戏仍可在内存中继续 */
  }
}

export function get(): GameStateData | null {
  return current;
}

export function reset(): GameStateData {
  current = defaultState();
  save();
  return current;
}

/** 组件唯一 ID（棋子的视觉 key 用，不参与合成判定） */
export function nextUid(prefix?: string): string {
  let n = 0;
  try {
    n = toInt(getStorage().getItem(COUNTER_KEY), 0) + 1;
    getStorage().setItem(COUNTER_KEY, String(n));
  } catch (err) {
    n = Math.floor(Math.random() * 1e9);
  }
  return (prefix || 'id') + '_' + n.toString(36);
}

export const GameState = {
  KEY: KEY,
  VERSION: VERSION,
  load: load,
  save: save,
  get: get,
  reset: reset,
  defaultState: defaultState,
  defaultPet: defaultPet,
  normalize: normalize,
  nextUid: nextUid,
  clone: clone
};
