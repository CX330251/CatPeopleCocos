/**
 * 测试公共工具：断言计数 + 内存存储。
 * 与旧 web 版 tests/smoke.js 的 ok/eq 输出口径保持一致（通过 N 项断言，失败 M 项）。
 *
 * 说明：freshState() 依赖阶段 2 Step 4 才创建的 platform/storage.ts、platform/state.ts，
 * 这两个模块就绪后再调用；Step 1 的最小测试只验证断言器与 MemoryStorage。
 */

/* ------------------------------ 断言 ------------------------------ */

let pass = 0;
const failures: string[] = [];

export function ok(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    pass++;
  } else {
    failures.push(name + (detail ? ' — ' + detail : ''));
  }
}

export function eq(name: string, actual: unknown, expected: unknown): void {
  ok(name, actual === expected, 'actual=' + String(actual) + ' expected=' + String(expected));
}

/** 直接记一条失败（用于 suite 抛错这类不是断言产生的失败） */
export function fail(message: string): void {
  failures.push(message);
}

export function passCount(): number {
  return pass;
}

export function failureList(): string[] {
  return failures.slice();
}

export function resetAssertions(): void {
  pass = 0;
  failures.length = 0;
}

/* ------------------------------ 存储 ------------------------------ */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Node 里没有 localStorage，用它顶替；行为对齐 localStorage（值一律存字符串） */
export class MemoryStorage implements StorageLike {
  private map: { [key: string]: string } = {};

  getItem(key: string): string | null {
    return Object.prototype.hasOwnProperty.call(this.map, key) ? this.map[key] : null;
  }

  setItem(key: string, value: string): void {
    this.map[key] = String(value);
  }

  removeItem(key: string): void {
    delete this.map[key];
  }

  dump(): { [key: string]: string } {
    return Object.assign({}, this.map);
  }
}

/* ------------------------------ 状态重置 ------------------------------ */

declare const require: (id: string) => any;

/**
 * 换一个全新的内存存储并重新读档，返回默认状态。
 * 每组测试开头调用，避免上一组的存档/uid 计数漏到下一组
 * （旧版靠 vm 沙箱天然隔离；ES module 共享实例，必须手动重置）。
 */
export function freshState(): any {
  const storage = require('../assets/scripts/platform/storage');
  const state = require('../assets/scripts/platform/state');
  storage.setStorage(new MemoryStorage());
  return state.GameState.load();
}
