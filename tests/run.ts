/**
 * 测试入口：按 suite 执行并汇总，输出口径与旧 web 版 tests/smoke.js 一致。
 * 用法（在项目根）：
 *   node "$TSC" -p tsconfig.test.json && node temp/test-build/tests/run.js
 */
import { passCount, failureList, fail } from './helpers';
import { testHarness } from './helpers.test';
import { testShop } from './shop.test';
import { testBackground, testMigration } from './state.test';
import { testTilePalette } from './palette.test';
import { testHealLogic, testSwitchCat } from './pet.test';
import { testArt } from './art.test';
import { testBoardShape } from './board.test';

const suites: Array<[string, () => void]> = [
  ['测试骨架', testHarness],
  ['批量购买', testShop],
  ['背景凹槽与存档', testBackground],
  ['存档迁移', testMigration],
  ['棋子配色', testTilePalette],
  ['用药判定', testHealLogic],
  ['切换小猫', testSwitchCat],
  ['美术资源', testArt],
  ['棋盘规格', testBoardShape]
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
