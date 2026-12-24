/**
 * 订单层：无限订单队列（按 orders 表循环），界面同屏展示 3 个。
 * 合成成功时推进队首订单，完成后立即结算金币 / 信用并补位。
 * 由旧 web 版 js/orders.js 逐行迁移。
 */
import { D } from './data';
import type { GameState, Order, OrderTemplate } from './types';

const VISIBLE = D.config.ORDERS_VISIBLE;

export function configAt(seq: number): OrderTemplate {
  return D.orders[seq % D.orders.length];
}

export function makeOrder(config: OrderTemplate, seq: number): Order {
  return {
    uid: 'order_' + seq,
    orderID: config.orderID,
    mergeNeeded: config.merge_needed,
    progress: 0,
    coinsReward: config.coins_reward,
    creditReward: config.credit_reward,
    tiliCost: config.tili_cost
  };
}

function pushNext(state: GameState): Order {
  const order = makeOrder(configAt(state.orderSeq), state.orderSeq);
  state.orderSeq += 1;
  state.orders.push(order);
  return order;
}

/** 保证订单栏始终有 3 个订单（读档 / 首次进入时调用） */
export function ensure(state: GameState): Order[] {
  if (!Array.isArray(state.orders)) state.orders = [];
  if (!Number.isFinite(state.orderSeq)) state.orderSeq = 0;
  while (state.orders.length > VISIBLE) state.orders.pop();
  while (state.orders.length < VISIBLE) pushNext(state);
  return state.orders;
}

/**
 * 合成成功：进度记到队首订单。
 * @returns 本回合完成的订单（通常 0 或 1 个）
 */
export function applyMerge(state: GameState): Order[] {
  const completed: Order[] = [];
  if (!state.orders.length) return completed;

  const order = state.orders[0];
  order.progress = Math.min(order.mergeNeeded, order.progress + 1);

  if (order.progress >= order.mergeNeeded) {
    completed.push(order);
    state.coins += order.coinsReward;
    state.credit += order.creditReward;
    state.orders.shift();
    pushNext(state);
  }
  return completed;
}

export const Orders = {
  ensure: ensure,
  applyMerge: applyMerge,
  configAt: configAt,
  makeOrder: makeOrder
};
