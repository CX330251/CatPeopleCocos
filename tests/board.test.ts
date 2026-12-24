/* ------------------------------ 8. 棋盘规格 ------------------------------ */
import { ok, eq, freshState } from './helpers';
import { D } from '../assets/scripts/core/data';
import { Board } from '../assets/scripts/core/board';
import { GameState } from '../assets/scripts/platform/state';

export function testBoardShape(): void {
  freshState();
  const CFG = D.config;

  eq('列数 7', CFG.BOARD_COLS, 7);
  eq('行数 9', CFG.BOARD_ROWS, 9);
  eq('总格数 63', Board.SIZE, 63);
  eq('列 7', Board.COLS, 7);
  eq('行 9', Board.ROWS, 9);

  // 存档棋盘尺寸跟 config 一致
  const state = GameState.defaultState();
  eq('默认棋盘长度', state.board.length, 63);
  ok('默认棋盘全空', state.board.every(function (x) { return x === null; }));

  // 满盘时 63 格都能塞满，第 64 次生成返回 null
  const full = GameState.defaultState();
  let count = 0;
  for (let i = 0; i < 70; i++) {
    if (Board.spawn(full) === null) break;
    count++;
  }
  eq('最多生成 63 枚', count, 63);
  eq('第 64 次返回 null', Board.emptyIndices(full.board).length, 0);
  eq('满盘后再生成仍为 null', Board.spawn(full), null);

  // 索引仍是行优先：7 列 × 9 行
  eq('第 0 行第 0 列', full.board[0] !== null, true);
  eq('第 0 行第 6 列', full.board[6] !== null, true);
  eq('第 1 行第 0 列', full.board[7] !== null, true);
  eq('最后一格', full.board[62] !== null, true);

  // 旧存档（9 列布局）读进来：格子总数同为 63，棋子不能丢
  const legacy = GameState.defaultState();
  legacy.version = 3;
  legacy.wordlist = [{ id: 'w01', zh: '猫', en: 'cat', weight: 1 }];
  legacy.board = new Array(63).fill(null);
  for (let i = 0; i < 63; i++) {
    legacy.board[i] = { wordId: 'w01', lang: i % 2 ? 'en' : 'zh', uid: 'p_' + i };
  }
  const loaded = GameState.normalize(legacy);
  const kept = loaded.board.filter(Boolean).length;
  eq('旧存档棋子全部保留', kept, 63);
  eq('读档后棋盘长度', loaded.board.length, 63);
}
