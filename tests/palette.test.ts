/* ------------------------------ 4. 棋子配色 ------------------------------ */
import { ok, eq, freshState } from './helpers';
import { D } from '../assets/scripts/core/data';
import { Board } from '../assets/scripts/core/board';

export function testTilePalette(): void {
  const state = freshState();

  const size = D.config.TILE_PALETTE;
  eq('色板 8 套', size, 8);

  // 用真实的 uid 生成方式（nextUid 产出 p_1a 这类短连号串）
  const paletteOf = function (uid: string) { return Board.paletteIndex(uid, size); };

  let sameColor = 0;
  const trials = 2000;
  for (let i = 0; i < trials; i++) {
    const a = paletteOf('p_' + (i * 2 + 1).toString(36));
    const b = paletteOf('p_' + (i * 2 + 2).toString(36));
    if (a === b) sameColor++;
  }
  const rate = sameColor / trials;
  // 期望 1/8 = 0.125，允许 ±3%
  ok('同色概率接近 1/8', Math.abs(rate - 0.125) < 0.03, 'rate=' + rate.toFixed(3));

  // 8 套都要被抽到，且分布不能明显偏斜
  const bucket = new Array(size).fill(0);
  for (let i = 0; i < 4000; i++) bucket[paletteOf('p_' + i.toString(36))]++;
  eq('8 套都被抽到', bucket.filter(function (n: number) { return n > 0; }).length, 8);
  const min = Math.min.apply(null, bucket);
  const max = Math.max.apply(null, bucket);
  ok('分布无明显偏斜', max < min * 1.6, 'min=' + min + ' max=' + max);

  // 同一 uid 必须稳定（读档不跳色）
  eq('uid 配色稳定', paletteOf('p_abc'), paletteOf('p_abc'));

  // 同一词条的中英文两颗棋子，用真实 spawn 出来的 uid 校验
  state.wordlist = [{ id: 'w01', zh: '猫', en: 'cat', weight: 1 }];
  const sameWordDiffColor: boolean[] = [];
  const rng = (function () {
    let s = 7;
    return function () { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  })();
  for (let i = 0; i < 200; i++) {
    state.board = Board.create();
    Board.spawn(state, rng);
    Board.spawn(state, rng);
    const pieces = state.board.filter(Boolean);
    if (pieces.length === 2 && pieces[0]!.wordId === pieces[1]!.wordId) {
      sameWordDiffColor.push(paletteOf(pieces[0]!.uid) !== paletteOf(pieces[1]!.uid));
    }
  }
  ok('同词条两颗棋子有样本', sameWordDiffColor.length > 20, 'n=' + sameWordDiffColor.length);
  const diffRate = sameWordDiffColor.filter(Boolean).length / sameWordDiffColor.length;
  ok('同词条两颗棋子多数不同色', diffRate > 0.75, 'diffRate=' + diffRate.toFixed(3));
}
