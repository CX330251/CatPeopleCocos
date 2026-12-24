/**
 * 商店层：按 store_items 表校验库存与金币，购买后分流写入。
 * 由旧 web 版 js/shop.js 逐行迁移。
 *
 * 分流规则：
 *  - consumable:true  → state.inventory（用一次减一，无限供应）
 *  - consumable:false → state.wardrobe（永久持有，limited 库存）
 *
 * 批量购买：
 *  - 单次上限 SHOP_MAX_QTY（99）
 *  - 一次性扣款、一次性入包，金币不足时整单失败，不做部分购买
 */
import { D } from './data';
import type { GameState, StoreItem } from './types';

const MAX_QTY = D.config.SHOP_MAX_QTY || 99;
// 与 state.ts 的堆叠上限保持一致，避免买进超过存档上限的数量
const MAX_STACK = D.config.INVENTORY_MAX || 9999;

type BuyResult = {
  ok: boolean;
  reason?: string | null;
  item?: StoreItem;
  qty?: number;
  total?: number;
  max?: number;
  consumable?: boolean;
};

export function itemById(itemID: string): StoreItem | null {
  for (let i = 0; i < D.store_items.length; i++) {
    if (D.store_items[i].itemID === itemID) return D.store_items[i];
  }
  return null;
}

export function isConsumable(item: StoreItem | null): boolean {
  return !!(item && item.consumable);
}

/** 背包数量（消耗品） */
export function owned(state: GameState, itemID: string): number {
  if (!state.inventory) return 0;
  const n = Number(state.inventory[itemID]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** 衣柜数量（永久品） */
export function inWardrobe(state: GameState, itemID: string): number {
  if (!state.wardrobe) return 0;
  const n = Number(state.wardrobe[itemID]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function priceOf(item: StoreItem): number {
  return Math.max(0, Number(item.price) || 0);
}

/**
 * 剩余库存。
 * 消耗品无限供应，永远返回 Infinity；永久品 = 表里的 num - 已购数量。
 */
export function stock(state: GameState, itemID: string): number {
  const item = itemById(itemID);
  if (!item) return 0;
  if (isConsumable(item)) return Infinity;
  const total = Math.max(0, Number(item.num) || 0);
  return Math.max(0, total - inWardrobe(state, itemID));
}

export function soldOut(state: GameState, itemID: string): boolean {
  return stock(state, itemID) <= 0;
}

/** 背包还能塞多少个（消耗品）/ 库存还剩几个（永久品） */
export function stockLimit(state: GameState, itemID: string): number {
  const item = itemById(itemID);
  if (!item) return 0;
  if (isConsumable(item)) {
    const room = MAX_STACK - owned(state, itemID);
    return room > 0 ? room : 0;
  }
  return stock(state, itemID);
}

/** 当前金币最多能买几个（单价 0 视为不受限） */
export function affordable(state: GameState, itemID: string): number {
  const item = itemById(itemID);
  if (!item) return 0;
  const price = priceOf(item);
  if (price <= 0) return MAX_STACK;
  return Math.max(0, Math.floor((Number(state.coins) || 0) / price));
}

/**
 * 这一单最多能买几个：库存、金币、单次上限三者取小。
 * 返回 0 时用 blockReason() 查具体原因。
 */
export function maxBuyable(state: GameState, itemID: string): number {
  const item = itemById(itemID);
  if (!item) return 0;
  return Math.max(0, Math.min(MAX_QTY, stockLimit(state, itemID), affordable(state, itemID)));
}

/** 买不了时的原因：missing / full / soldout / coins / null（可以买） */
export function blockReason(state: GameState, itemID: string): string | null {
  const item = itemById(itemID);
  if (!item) return 'missing';
  if (stockLimit(state, itemID) <= 0) return isConsumable(item) ? 'full' : 'soldout';
  if (affordable(state, itemID) <= 0) return 'coins';
  return null;
}

/**
 * 数量归一化：只处理下界（0 / 负数 / NaN 都当 1）。
 * 上界故意不在这里截断——超过可买上限要显式失败，
 * 否则「请求 500 个」会被悄悄成交成 99 个，玩家看到的账单和意图不一致。
 */
function normalizeQty(qty: number | undefined): number {
  const n = Math.floor(Number(qty));
  if (!Number.isFinite(n) || n < 1) return 1;
  return n;
}

/**
 * 批量购买商品。
 * reason: missing / soldout / full / coins / partial（请求量超过可买上限，整单失败）
 */
export function buy(state: GameState, itemID: string, qty?: number): BuyResult {
  const item = itemById(itemID);
  if (!item) return { ok: false, reason: 'missing' };

  const want = normalizeQty(qty);
  const max = maxBuyable(state, itemID);

  if (max <= 0) {
    return { ok: false, reason: blockReason(state, itemID), item: item, max: 0 };
  }
  if (want > max) {
    return { ok: false, reason: 'partial', item: item, max: max };
  }

  const total = priceOf(item) * want;
  if ((Number(state.coins) || 0) < total) {
    return { ok: false, reason: 'coins', item: item, max: max, total: total };
  }

  state.coins -= total;

  if (isConsumable(item)) {
    if (!state.inventory) state.inventory = {};
    state.inventory[itemID] = owned(state, itemID) + want;
  } else {
    if (!state.wardrobe) state.wardrobe = {};
    state.wardrobe[itemID] = inWardrobe(state, itemID) + want;
  }

  return {
    ok: true,
    item: item,
    qty: want,
    total: total,
    max: maxBuyable(state, itemID),
    consumable: isConsumable(item)
  };
}

/** 消耗一个（由 pet.ts 调用），返回是否成功 */
export function consume(state: GameState, itemID: string): boolean {
  if (owned(state, itemID) <= 0) return false;
  state.inventory[itemID] = owned(state, itemID) - 1;
  if (state.inventory[itemID] <= 0) delete state.inventory[itemID];
  return true;
}

export const Shop = {
  MAX_QTY: MAX_QTY,
  itemById: itemById,
  isConsumable: isConsumable,
  owned: owned,
  inWardrobe: inWardrobe,
  stock: stock,
  soldOut: soldOut,
  stockLimit: stockLimit,
  affordable: affordable,
  maxBuyable: maxBuyable,
  blockReason: blockReason,
  buy: buy,
  consume: consume
};
