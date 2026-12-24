/* ------------------------------ 1. 批量购买 ------------------------------ */
import { ok, eq, freshState } from './helpers';
import { Shop } from '../assets/scripts/core/shop';

export function testShop(): void {
  const state = freshState();
  state.coins = 500;

  // 单价 30 的猫粮，买 5 个
  const r = Shop.buy(state, '001', 5);
  ok('buy 成功', r.ok === true);
  eq('扣除金币', state.coins, 350);
  eq('入包数量', Shop.owned(state, '001'), 5);
  eq('返回数量', r.qty, 5);
  eq('返回总价', r.total, 150);

  // 金币不足整单失败，不做部分购买
  const poor = freshState();
  poor.coins = 50;
  const r2 = Shop.buy(poor, '001', 5);
  ok('金币不足整单失败', r2.ok === false && r2.reason === 'partial', JSON.stringify(r2));
  eq('失败不扣金币', poor.coins, 50);
  eq('失败不入包', Shop.owned(poor, '001'), 0);

  // 数量超过单次上限 99：显式失败，不静默截断
  const rich = freshState();
  rich.coins = 100000;
  const r3 = Shop.buy(rich, '001', 500);
  ok('超上限整单失败', r3.ok === false && r3.reason === 'partial', JSON.stringify(r3));
  eq('可买上限为 99', Shop.maxBuyable(rich, '001'), 99);
  eq('失败不扣金币', rich.coins, 100000);

  const r4 = Shop.buy(rich, '001', 99);
  ok('买 99 个成功', r4.ok === true, JSON.stringify(r4));
  eq('买满 99', Shop.owned(rich, '001'), 99);
  eq('99 个总价', rich.coins, 100000 - 30 * 99);

  // 永久品受库存限制：num:1 的衣服只能买 1 件
  const cloth = freshState();
  cloth.coins = 10000;
  eq('衣服可买上限', Shop.maxBuyable(cloth, '007'), 1);
  const r5 = Shop.buy(cloth, '007', 1);
  ok('衣服买 1 件成功', r5.ok === true);
  eq('衣服进衣柜', Shop.inWardrobe(cloth, '007'), 1);
  eq('衣服售罄', Shop.soldOut(cloth, '007'), true);
  ok('再次购买售罄', Shop.buy(cloth, '007', 1).reason === 'soldout');

  // 数量归一化：0 / 负数 / NaN 都当 1
  const norm = freshState();
  norm.coins = 500;
  eq('qty=0 归一为 1', Shop.buy(norm, '001', 0).qty, 1);
  eq('qty=-3 归一为 1', Shop.buy(norm, '001', -3).qty, 1);
  eq('qty=NaN 归一为 1', Shop.buy(norm, '001', NaN).qty, 1);
  eq('qty=小数取整', Shop.buy(norm, '001', 2.7).qty, 2);

  // blockReason 文案分支
  const empty = freshState();
  empty.coins = 0;
  eq('无钱原因', Shop.blockReason(empty, '001'), 'coins');
  eq('不存在商品', Shop.blockReason(empty, 'zzz'), 'missing');
}
