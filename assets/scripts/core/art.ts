/**
 * 资源层：把「资源 ID」解析为 Cocos 资源 key（resources.load 用的路径）。
 * 由旧 web 版 js/art.js 迁移，只保留纯查询部分：
 *  - 旧版拼 HTML（iconHTML / catHTML / decorHTML / bgHTML / handleError）与
 *    Image 预热在 Cocos 里用不到（改用 SpriteFrame），未迁移；
 *  - 内联 SVG fallback（js/icons.js）也暂不迁移。
 *
 * manifest 通过 setManifest() 注入：
 *  - Cocos 运行时：resources.load('config/manifest', JsonAsset) 后 setManifest(asset.json)
 *  - Node 测试：直接 require/读文件后 setManifest(...)
 *
 * 返回的 key 形如 'art/icons/coin'、'art/cats/001/idle'，不带扩展名，
 * 也不带 '/spriteFrame' 后缀；加载时由调用方拼 `key + '/spriteFrame'`
 * （auto-atlas 里的图同样按各自资源路径取 spriteFrame）。
 */
import type { ArtManifest, ManifestBackgroundRow, ManifestCatRow, ManifestDecorRow, ManifestIconRow } from './types';

function emptyManifest(): ArtManifest {
  return { version: 0, base: 'art/', icons: {}, cats: {}, decor: {}, backgrounds: {} };
}

let manifest: ArtManifest | null = null;
let base = 'art/';
let warned = false;
const status: { [key: string]: string } = {};   // key -> 'ok' | 'missing'

export function setManifest(m: ArtManifest | null): void {
  manifest = m && typeof m === 'object' ? m : null;
  base = (manifest && manifest.base) || 'art/';
  if (base && base.charAt(base.length - 1) !== '/') base += '/';
  Object.keys(status).forEach(function (k) { delete status[k]; });
  warned = false;
}

function readManifest(): ArtManifest {
  if (manifest) return manifest;
  if (!warned) {
    warned = true;
    console.warn('[Art] manifest 未设置，返回空表');
  }
  return emptyManifest();
}

/** manifest 版本号：资源变化时的信号（旧版用于破 URL 缓存） */
export function manifestVersion(): number {
  const n = Number(readManifest().version);
  return Number.isFinite(n) ? n : 0;
}

/** 去掉扩展名并拼上 base，得到 Cocos resources 路径 */
function resourceKey(file: string): string {
  if (!file) return '';
  const noExt = file.replace(/\.(png|jpg|jpeg|webp|svg)$/i, '');
  return base + noExt.replace(/^\/+/, '');
}

/* ------------------------------ 图标 ------------------------------ */

export function iconRow(name: string): ManifestIconRow | null {
  const row = readManifest().icons[name] || null;
  status['icon:' + name] = row ? 'ok' : 'missing';
  return row;
}

/** 图标资源 key（如 'art/icons/coin'） */
export function iconKey(name: string): string | null {
  const row = iconRow(name);
  return row && row.file ? resourceKey(row.file) : null;
}

/* ------------------------------ 猫咪立绘 ------------------------------ */

export function catRow(catID: string): ManifestCatRow | null {
  return readManifest().cats[catID] || null;
}

/** 某只猫某表情对应的文件名（如 'idle.png'）；无记录返回 null */
export function expressionFile(catID: string, expr: string): string | null {
  const row = catRow(catID);
  if (!row) return null;
  if (row.expressions && row.expressions[expr]) return row.expressions[expr];
  if (row.expressions && row.expressions[expr] === null) return null;
  return row.base || null;
}

/** 某只猫某表情的资源 key（如 'art/cats/001/idle'） */
export function catKey(catID: string, expr?: string): string | null {
  const row = catRow(catID);
  const file = expressionFile(catID, expr || 'idle');
  if (!row || !file) {
    status['cat:' + catID] = 'missing';
    return null;
  }
  status['cat:' + catID] = 'ok';
  return resourceKey((row.dir || '') + file);
}

/** 数据表里的 icon 字段（catOrange 等），用于小头像 */
export function catIconKey(catID: string): string | null {
  const row = catRow(catID);
  return row && row.icon ? row.icon : null;
}

/* ------------------------------ 装饰 ------------------------------ */

export function decorRow(decorID: string): ManifestDecorRow | null {
  return readManifest().decor[decorID] || null;
}

/** 装饰资源 key（如 'art/decor/d01'；b01 指向 backgrounds/home） */
export function decorKey(decorID: string): string | null {
  const row = decorRow(decorID);
  if (!row || !row.file) {
    status['decor:' + decorID] = 'missing';
    return null;
  }
  status['decor:' + decorID] = 'ok';
  return resourceKey(row.file);
}

/* ------------------------------ 房间背景 ------------------------------ */

export function bgRow(key: string): ManifestBackgroundRow | null {
  return readManifest().backgrounds[key] || null;
}

/** 背景资源 key（如 'art/backgrounds/home'） */
export function bgKey(key: string): string | null {
  const row = bgRow(key);
  if (!row || !row.file) {
    status['bg:' + key] = 'missing';
    return null;
  }
  status['bg:' + key] = 'ok';
  return resourceKey(row.file);
}

/** 背景蒙层强度（0~1，裁切到合法范围） */
export function bgOverlay(key: string): number {
  const row = bgRow(key);
  const n = row ? Number(row.overlay) : 0;
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
}

/* ------------------------------ 体检 ------------------------------ */

export function missing(): string[] {
  return Object.keys(status).filter(function (k) { return status[k] !== 'ok'; });
}

export function report(): { status: { [key: string]: string }; missing: string[]; manifest: number } {
  return { status: Object.assign({}, status), missing: missing(), manifest: manifestVersion() };
}

/**
 * 列出 manifest 里所有资源 key（供 QA / 测试与磁盘文件核对）。
 * 返回 { icons, cats, decor, backgrounds } 四组 key 数组。
 */
export function allKeys(): {
  icons: string[];
  cats: string[];
  decor: string[];
  backgrounds: string[];
} {
  const m = readManifest();
  return {
    icons: Object.keys(m.icons).map(function (k) { return resourceKey(m.icons[k].file); }),
    cats: Object.keys(m.cats).reduce(function (acc: string[], catID) {
      const row = m.cats[catID];
      Object.keys(row.expressions || {}).forEach(function (expr) {
        const file = row.expressions[expr];
        if (file) acc.push(resourceKey((row.dir || '') + file));
      });
      return acc;
    }, []),
    decor: Object.keys(m.decor).map(function (k) { return resourceKey(m.decor[k].file); }),
    backgrounds: Object.keys(m.backgrounds).map(function (k) { return resourceKey(m.backgrounds[k].file); })
  };
}

export const Art = {
  setManifest: setManifest,
  manifestVersion: manifestVersion,
  iconKey: iconKey,
  catRow: catRow,
  expressionFile: expressionFile,
  catKey: catKey,
  catIconKey: catIconKey,
  decorKey: decorKey,
  bgKey: bgKey,
  bgOverlay: bgOverlay,
  missing: missing,
  report: report,
  allKeys: allKeys
};
