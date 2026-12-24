/**
 * 图鉴层：展示玩家实际拥有的猫咪、服装、物品与装饰。
 * 由旧 web 版 js/collection.js 逐行迁移。
 *  - 猫咪来自 cats_home + 已领养记录
 *  - 服装 / 物品来自 store_items（wardrobe 永久品 / inventory 消耗品）
 *  - 装饰来自 decor_items + decorOwned
 */
import { D } from './data';
import { unlockedCats } from './cattery';
import { inWardrobe, owned as ownedCount } from './shop';
import { decorById, isEquipped } from './decor';
import type { GameState } from './types';

export interface CatCard {
  catID: string;
  name: string;
  type: string;
  icon: string;
  artKey: string;
}

export interface ItemCard {
  itemID: string;
  name: string;
  icon: string;
  count: number;
  type?: string;
}

export interface DecorCard {
  decorID: string;
  name: string;
  icon: string;
  slot: string;
  desc?: string;
  equipped: boolean;
}

export interface CollectionSummary {
  cats: number;
  clothes: number;
  clothesKinds: number;
  items: number;
  itemKinds: number;
  decor: number;
}

export function cats(state: GameState): CatCard[] {
  return unlockedCats(state).map(function (cat) {
    return {
      catID: cat.catID,
      name: cat.name,
      type: cat.type,
      icon: cat.icon,
      artKey: cat.artKey || cat.catID
    };
  });
}

export function clothes(state: GameState): ItemCard[] {
  const list: ItemCard[] = [];
  D.store_items.forEach(function (item) {
    if (item.type !== 'clothes') return;
    const count = inWardrobe(state, item.itemID);
    if (count > 0) {
      list.push({
        itemID: item.itemID,
        name: item.name,
        icon: item.icon,
        count: count
      });
    }
  });
  return list;
}

/** 背包里的消耗品 */
export function items(state: GameState): ItemCard[] {
  const list: ItemCard[] = [];
  D.store_items.forEach(function (item) {
    if (!item.consumable) return;
    const count = ownedCount(state, item.itemID);
    if (count > 0) {
      list.push({
        itemID: item.itemID,
        name: item.name,
        type: item.type,
        icon: item.icon,
        count: count
      });
    }
  });
  return list;
}

/** 已购买的装饰（含是否装备） */
export function decor(state: GameState): DecorCard[] {
  const owned = Array.isArray(state.decorOwned) ? state.decorOwned : [];
  const list: DecorCard[] = [];
  owned.forEach(function (decorID) {
    const d = decorById(decorID);
    if (d) {
      list.push({
        decorID: d.decorID,
        name: d.name,
        icon: d.icon,
        slot: d.slot,
        desc: d.desc,
        equipped: isEquipped(state, decorID)
      });
    }
  });
  return list;
}

export function summary(state: GameState): CollectionSummary {
  const catList = cats(state);
  const clothesList = clothes(state);
  const itemList = items(state);
  const decorList = decor(state);

  let clothesCount = 0;
  clothesList.forEach(function (item) { clothesCount += item.count; });
  let itemCount = 0;
  itemList.forEach(function (item) { itemCount += item.count; });

  return {
    cats: catList.length,
    clothes: clothesCount,
    clothesKinds: clothesList.length,
    items: itemCount,
    itemKinds: itemList.length,
    decor: decorList.length
  };
}

export const Collection = {
  cats: cats,
  clothes: clothes,
  items: items,
  decor: decor,
  summary: summary
};
