/* ------------------------------ 7. 美术资源解析（Cocos 版：ID → 资源 key） ------------------------------ */
import { ok, eq, loadManifest } from './helpers';
import { Art } from '../assets/scripts/core/art';

export function testArt(): void {
  const manifest = loadManifest();
  Art.setManifest(manifest);

  eq('manifest 版本', Art.manifestVersion(), 3);
  eq('背景解析出 key', Art.bgKey('home'), 'art/backgrounds/home');
  eq('背景蒙层强度', Art.bgOverlay('home'), 0.16);
  eq('未知背景 key 为空', Art.bgKey('nope'), null);
  eq('未知背景蒙层为 0', Art.bgOverlay('nope'), 0);

  // 图标 / 猫 / 装饰
  eq('图标 key', Art.iconKey('coin'), 'art/icons/coin');
  eq('未知图标为空', Art.iconKey('nope'), null);
  eq('猫 idle key', Art.catKey('001'), 'art/cats/001/idle');
  eq('猫 happy key', Art.catKey('001', 'happy'), 'art/cats/001/happy');
  eq('未知猫为空', Art.catKey('999'), null);
  eq('装饰 key', Art.decorKey('d01'), 'art/decor/d01');
  eq('背景装饰 b01 指向 backgrounds/home', Art.decorKey('b01'), 'art/backgrounds/home');
  eq('未知装饰为空', Art.decorKey('zzz'), null);

  // 小头像 icon 字段
  eq('猫小头像图标名', Art.catIconKey('001'), 'catOrange');

  // 缺资源记入 missing
  Art.iconKey('nope');
  ok('未知资源记入 missing', Art.missing().indexOf('icon:nope') !== -1, JSON.stringify(Art.missing()));
}
