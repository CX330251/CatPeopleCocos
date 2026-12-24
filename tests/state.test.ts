/* ------------------------------ 2. 背景凹槽与存档 / 3. 存档迁移 ------------------------------ */
import { ok, eq, freshState } from './helpers';
import { Decor } from '../assets/scripts/core/decor';
import { GameState } from '../assets/scripts/platform/state';
import { Shop } from '../assets/scripts/core/shop';

export function testBackground(): void {
  const state = freshState();

  eq('默认凹槽含 bg', Object.prototype.hasOwnProperty.call(state.decorEquipped, 'bg'), true);
  eq('默认无背景', state.decorEquipped.bg, null);
  eq('未装备时回落默认 key', Decor.backgroundKey(state), 'home');

  // 购买背景装饰
  state.hearts = 500;
  const buy = Decor.buy(state, 'b01');
  ok('买背景成功', buy.ok === true);
  eq('扣爱心', state.hearts, 380);
  ok('背景已拥有', Decor.owned(state, 'b01'));

  const eqp = Decor.equip(state, 'b01');
  ok('装备背景成功', eqp.ok === true);
  eq('bg 凹槽写入', state.decorEquipped.bg, 'b01');
  const bg = Decor.background(state);
  eq('background() 返回装饰', bg ? bg.decorID : null, 'b01');
  eq('backgroundKey 用 artKey', Decor.backgroundKey(state), 'home');

  // 背景不产生数值加成
  const eff = Decor.effects(state);
  eq('背景不影响爱心倍率', eff.heartRateMul, 1);
  eq('背景不影响心情上限', eff.moodMaxAdd, 0);

  // 卸下后回到 null
  const off = Decor.equip(state, 'b01');
  ok('再点一次卸下', off.ok === true && off.unequipped === true);
  eq('卸下后 bg 为 null', state.decorEquipped.bg, null);

  // 保存 / 读取往返
  Decor.equip(state, 'b01');
  const raw = JSON.parse(JSON.stringify(state));
  const round = GameState.normalize(raw);
  eq('存档往返保留 bg', round.decorEquipped.bg, 'b01');
  ok('存档往返背景仍拥有', round.decorOwned.indexOf('b01') !== -1);
  eq('存档版本', round.version, 4);

  // v3 旧存档（没有 bg 槽）迁移
  const v3 = GameState.defaultState();
  delete (v3.decorEquipped as { [slot: string]: string | null }).bg;
  v3.version = 3;
  v3.decorEquipped.floor = 'd01';
  v3.decorOwned = ['d01'];
  const migrated = GameState.normalize(v3);
  eq('v3 迁移后补出 bg 槽', migrated.decorEquipped.bg, null);
  eq('v3 迁移保留 floor', migrated.decorEquipped.floor, 'd01');
  eq('v3 迁移升版', migrated.version, 4);

  // 脏数据：bg 指向不存在或槽位不符的装饰要丢弃
  const dirty = GameState.defaultState();
  dirty.decorEquipped.bg = 'd01';   // d01 是 floor 槽
  const cleaned = GameState.normalize(dirty);
  eq('槽位不符的 bg 被清掉', cleaned.decorEquipped.bg, null);
}

export function testMigration(): void {
  freshState();

  // v2 存档：衣服混在 inventory 里
  const v2 = GameState.defaultState();
  v2.version = 2;
  v2.inventory = { '007': 2, '001': 3 };
  const out = GameState.normalize(v2);
  eq('v2 衣服迁到衣柜', Shop.inWardrobe(out, '007'), 2);
  eq('v2 衣服从背包移除', Shop.owned(out, '007'), 0);
  eq('v2 消耗品留在背包', Shop.owned(out, '001'), 3);

  // v3 存档：已经在 wardrobe 里，重跑会双计，必须不重跑
  const v3 = GameState.defaultState();
  v3.version = 3;
  v3.wardrobe = { '007': 1 };
  const out3 = GameState.normalize(v3);
  eq('v3 不重跑 v2 迁移', Shop.inWardrobe(out3, '007'), 1);
}
