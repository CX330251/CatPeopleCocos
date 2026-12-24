/**
 * 存储抽象：逻辑层不直接碰 localStorage，由外部注入 StorageLike。
 *  - Cocos 运行时：阶段 3 的 boot/GameRoot.ts 里 setStorage(sys.localStorage)
 *  - Node 测试：setStorage(new MemoryStorage())
 */
import type { StorageLike } from '../core/types';

let currentStorage: StorageLike | null = null;

export function setStorage(storage: StorageLike | null): void {
  currentStorage = storage;
}

export function getStorage(): StorageLike {
  if (currentStorage) return currentStorage;
  // 兜底：浏览器预览环境里可能有原生 localStorage
  const g = globalThis as unknown as { localStorage?: StorageLike };
  if (g.localStorage) return g.localStorage;
  throw new Error('[storage] no storage configured');
}
