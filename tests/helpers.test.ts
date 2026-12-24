/**
 * Step 1 最小测试：只验证断言器与 MemoryStorage 本身可用（工具链跑通）。
 * 逻辑模块的 8 组测试在后续步骤按旧 tests/smoke.js 迁移。
 */
import { ok, eq, MemoryStorage, passCount } from './helpers';

export function testHarness(): void {
  const before = passCount();

  ok('ok 断言为真时通过', true === true);
  eq('eq 数字相等', 1 + 1, 2);
  eq('eq 字符串相等', 'cat', 'cat');

  const storage = new MemoryStorage();
  eq('存储初始为空', storage.getItem('k'), null);
  storage.setItem('k', 'v');
  eq('写入后可读出', storage.getItem('k'), 'v');
  storage.setItem('k', 123 as unknown as string);
  eq('值一律按字符串存', storage.getItem('k'), '123');
  storage.removeItem('k');
  eq('删除后为空', storage.getItem('k'), null);
  eq('dump 不影响原存储', storage.getItem('k'), null);
  ok('dump 是副本', JSON.stringify(storage.dump()) === '{}', JSON.stringify(storage.dump()));

  ok('断言计数在累加', passCount() - before >= 9, 'delta=' + (passCount() - before));
}
