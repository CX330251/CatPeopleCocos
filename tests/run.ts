/**
 * 测试入口：按 suite 执行并汇总，输出口径与旧 tests/smoke.js 一致。
 * 用法（在项目根）：
 *   node "$TSC" -p tsconfig.test.json && node temp/test-build/tests/run.js
 */
import { passCount, failureList, fail } from './helpers';
import { testHarness } from './helpers.test';

const suites: Array<[string, () => void]> = [
  ['测试骨架', testHarness]
];

suites.forEach(function (pair: [string, () => void]) {
  try {
    pair[1]();
    console.log('✓ ' + pair[0]);
  } catch (err) {
    const message = err && (err as Error).message ? (err as Error).message : String(err);
    console.log('✗ ' + pair[0] + ' 抛错：' + message);
    fail(pair[0] + ' 抛错：' + message);
  }
});

console.log('');
const failures = failureList();
console.log('通过 ' + passCount() + ' 项断言，失败 ' + failures.length + ' 项');
if (failures.length) {
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
  process.exitCode = 1;
}
