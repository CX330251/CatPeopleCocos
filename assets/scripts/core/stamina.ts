/**
 * 体力层：每 1 分钟 +1，只有不满时自然恢复。
 * 采用「锚点时间戳」计算，刷新页面后按真实时间差补算。
 * 由旧 web 版 js/stamina.js 逐行迁移。
 */
import { D } from './data';
import type { GameState } from './types';

export const MAX = D.config.STAMINA_MAX;
export const REGEN_MS = D.config.STAMINA_REGEN_MS;

/**
 * 把状态中的体力按真实时间补齐到当前时刻。
 * @returns 本次补算恢复的点数
 */
export function sync(state: GameState, now?: number): number {
  const t = now || Date.now();
  if (state.stamina >= MAX) {
    state.stamina = MAX;
    state.staminaLastTick = t;
    return 0;
  }
  if (!Number.isFinite(state.staminaLastTick) || state.staminaLastTick > t) {
    state.staminaLastTick = t;
    return 0;
  }

  const elapsed = t - state.staminaLastTick;
  const gain = Math.floor(elapsed / REGEN_MS);
  if (gain <= 0) return 0;

  state.stamina = Math.min(MAX, state.stamina + gain);
  if (state.stamina >= MAX) {
    state.stamina = MAX;
    state.staminaLastTick = t;
  } else {
    state.staminaLastTick += gain * REGEN_MS;
  }
  return gain;
}

/**
 * 消耗体力。返回是否成功；体力不足时不扣费。
 */
export function spend(state: GameState, amount?: number, now?: number): boolean {
  const t = now || Date.now();
  const need = amount == null ? 1 : amount;
  sync(state, t);
  if (state.stamina < need) return false;
  // 从满体力开始消耗时，恢复倒计时从此刻重新开始
  if (state.stamina >= MAX && need > 0) state.staminaLastTick = t;
  state.stamina -= need;
  return true;
}

/**
 * 距离下一点体力恢复的毫秒数；满体力返回 0。
 */
export function nextIn(state: GameState, now?: number): number {
  const t = now || Date.now();
  if (state.stamina >= MAX) return 0;
  const elapsed = Math.max(0, t - state.staminaLastTick);
  const remain = REGEN_MS - (elapsed % REGEN_MS);
  return remain <= 0 ? REGEN_MS : remain;
}

export const Stamina = {
  MAX: MAX,
  REGEN_MS: REGEN_MS,
  sync: sync,
  spend: spend,
  nextIn: nextIn
};
