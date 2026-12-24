/* 最小 Node 声明：项目里没有 node_modules/@types/node，测试只需要这几个符号 */
declare const process: {
  exitCode?: number;
  argv: string[];
};
