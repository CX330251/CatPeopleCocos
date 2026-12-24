/**
 * 猫舍层：按 cats_home 表用信用分领养猫咪。
 * price 为 0 的猫自动入住，其余扣除信用分后写入 state.unlockedCats。
 * 由旧 web 版 js/cattery.js 逐行迁移。
 */
import { D } from './data';
import type { CatDef, GameState } from './types';

type UnlockResult = { ok: boolean; reason?: string; cat?: CatDef };

export function catById(catID: string): CatDef | null {
  for (let i = 0; i < D.cats_home.length; i++) {
    if (D.cats_home[i].catID === catID) return D.cats_home[i];
  }
  return null;
}

export function isUnlocked(state: GameState, catID: string): boolean {
  const cat = catById(catID);
  if (!cat) return false;
  if (!cat.price) return true;
  return Array.isArray(state.unlockedCats) && state.unlockedCats.indexOf(catID) !== -1;
}

/** 把免费猫补进存档（读档 / 首次进入时调用） */
export function ensureUnlocked(state: GameState): string[] {
  if (!Array.isArray(state.unlockedCats)) state.unlockedCats = [];
  D.cats_home.forEach(function (cat) {
    if (!cat.price && state.unlockedCats.indexOf(cat.catID) === -1) {
      state.unlockedCats.push(cat.catID);
    }
  });
  return state.unlockedCats;
}

/**
 * 领养猫咪。
 * reason: missing / owned / credit
 */
export function unlock(state: GameState, catID: string): UnlockResult {
  const cat = catById(catID);
  if (!cat) return { ok: false, reason: 'missing' };
  if (isUnlocked(state, catID)) return { ok: false, reason: 'owned', cat: cat };

  const price = Math.max(0, Number(cat.price) || 0);
  if (state.credit < price) return { ok: false, reason: 'credit', cat: cat };

  state.credit -= price;
  state.unlockedCats.push(catID);
  return { ok: true, cat: cat };
}

export function unlockedCats(state: GameState): CatDef[] {
  return D.cats_home.filter(function (cat) {
    return isUnlocked(state, cat.catID);
  });
}

export function unlockedCount(state: GameState): number {
  return unlockedCats(state).length;
}

export const Cattery = {
  catById: catById,
  isUnlocked: isUnlocked,
  ensureUnlocked: ensureUnlocked,
  unlock: unlock,
  unlockedCats: unlockedCats,
  unlockedCount: unlockedCount
};
