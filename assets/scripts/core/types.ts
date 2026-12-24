/**
 * 逻辑层公共类型定义（纯类型，无运行时代码）。
 * 字段以旧 web 版 js/data.js、js/state.js 里实际读写的形状为准。
 */

/* ------------------------------ 数据表 ------------------------------ */

export type StatKey = 'satiety' | 'mood' | 'health';

/** effects 项：{ stat, add | mul }，由 pet.ts / decor.ts 统一解释 */
export interface Effect {
  stat: string;
  add?: number;
  mul?: number;
}

export interface GameConfig {
  STAMINA_MAX: number;
  STAMINA_REGEN_MS: number;

  BOARD_COLS: number;
  BOARD_ROWS: number;
  EMPTY_THRESHOLD: number;
  TILT_EXISTING_FACTOR: number;
  TILT_NEW_FACTOR: number;
  ORDERS_VISIBLE: number;

  TILE_PALETTE: number;

  SHOP_MAX_QTY: number;
  INVENTORY_MAX: number;

  STAT_MAX: { [k in StatKey]: number };
  STAT_DECAY_MS: { [k in StatKey]: number };
  STAT_TICK_MS: number;

  HEALTH_DECAY_SATIETY: number;
  SICK_SATIETY: number;
  SICK_AFTER_MS: number;
  SICK_CHANCE: number;
  SICK_DURATION_MS: number;
  SICK_ACTIVE_WINDOW_MS: number;

  BOND_PER_LEVEL: number;
  BOND_MAX_LEVEL: number;
  BOND_BONUS_PER_LEVEL: number;

  HEART_MOOD_HIGH: number;
  EXPR_HAPPY_MOOD: number;
  HEART_MOOD_LOW: number;
  HEART_SATIETY_LOW: number;
  HEART_MUL_GOOD: number;
  HEART_MUL_BAD: number;
  HEART_MUL_SICK: number;
  HEART_MUL_WEAK_HEALTH: number;
  HEALTH_WEAK: number;

  HEART_TICK_MS: number;
  HEART_TICK_AMOUNT: number;
  HEART_TICK_MIN_SATIETY: number;
  HEART_TICK_MIN_MOOD: number;

  ACT_COOLDOWN_MS: { [action: string]: number };
  PLAY_COST_STAMINA: number;

  DECOR_SLOTS: string[];
  BACKGROUND_SLOT: string;
  BACKGROUND_DEFAULT: string;
}

export interface WordEntry {
  id: string;
  zh: string;
  en: string;
  weight: number;
}

/** orders 表里的模板（下划线命名），运行时订单见 Order */
export interface OrderTemplate {
  orderID: string;
  merge_needed: number;
  coins_reward: number;
  credit_reward: number;
  tili_cost: number;
}

export interface StoreItem {
  itemID: string;
  type: string;
  name: string;
  price: number;
  num: number;
  icon: string;
  consumable: boolean;
  restock: string;
  hearts?: number;
  bond?: number;
  effects: Effect[];
  cure?: boolean;
  immuneMs?: number;
  desc?: string;
}

export interface DecorItem {
  decorID: string;
  name: string;
  price: number;
  icon: string;
  slot: string;
  artKey?: string;
  effects: Effect[];
  desc?: string;
}

export interface CatDef {
  catID: string;
  type: string;
  name: string;
  price: number;
  num: number;
  icon: string;
  artKey?: string;
}

export interface CatGameDataShape {
  config: GameConfig;
  wordlist: WordEntry[];
  orders: OrderTemplate[];
  store_items: StoreItem[];
  decor_items: DecorItem[];
  cats_home: CatDef[];
}

/* ------------------------------ 运行态 ------------------------------ */

export interface BoardPiece {
  wordId: string;
  lang: 'zh' | 'en';
  uid: string;
}

/** 运行时订单：由 orders.makeOrder 生成，字段是驼峰命名 */
export interface Order {
  uid: string;
  orderID: string;
  mergeNeeded: number;
  progress: number;
  coinsReward: number;
  creditReward: number;
  tiliCost: number;
}

export interface DecayAcc {
  satiety: number;
  mood: number;
  health: number;
}

export interface PetState {
  satiety: number;
  mood: number;
  health: number;
  bond: number;
  statsLastTick: number;
  lowSatietySince: number;
  sickUntil: number;
  immuneUntil: number;
  lastHeartTick: number;
  heartProgress: number;
  decayAcc: DecayAcc;
}

export interface GameState {
  version: number;
  coins: number;
  credit: number;
  hearts: number;
  stamina: number;
  staminaLastTick: number;
  wordlist: WordEntry[];
  wordlistSource: 'default' | 'custom';
  board: (BoardPiece | null)[];
  orders: Order[];
  orderSeq: number;
  inventory: { [itemID: string]: number };
  wardrobe: { [itemID: string]: number };
  decorOwned: string[];
  decorEquipped: { [slot: string]: string | null };
  cooldowns: { [action: string]: number };
  unlockedCats: string[];
  activeCat: string | null;
  pets: { [catID: string]: PetState };
}

/** decor.effects() 聚合后的系数对象（中立值见 decor.neutralEffects） */
export interface DecorEffects {
  moodMaxAdd: number;
  heartRateMul: number;
  satietyDecayMul: number;
  playMoodAdd: number;
  feedSatietyMul: number;
  bondGainAdd: number;
}

/* ------------------------------ 平台 ------------------------------ */

/** 存储抽象：Cocos 运行时传 sys.localStorage，测试传 MemoryStorage */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/* ------------------------------ 美术清单 manifest.json ------------------------------ */

export interface ManifestIconRow {
  file: string;
  fallback?: string;
}

export interface ManifestCatRow {
  name: string;
  dir: string;
  base: string;
  w: number;
  h: number;
  anchor?: string;
  icon?: string;
  expressions: { [expr: string]: string };
  fallback?: { type?: string; key?: string };
}

export interface ManifestDecorRow {
  file: string;
  w: number;
  h: number;
  fallback?: string;
}

export interface ManifestBackgroundRow {
  name?: string;
  file: string;
  w: number;
  h: number;
  fit?: string;
  overlay?: number;
  fallback?: { type?: string; key?: string };
}

export interface ArtManifest {
  version: number;
  base: string;
  icons: { [key: string]: ManifestIconRow };
  cats: { [catID: string]: ManifestCatRow };
  decor: { [decorID: string]: ManifestDecorRow };
  backgrounds: { [key: string]: ManifestBackgroundRow };
}
