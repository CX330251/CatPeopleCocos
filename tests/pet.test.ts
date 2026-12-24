/* ------------------------------ 5. 用药判定 / 6. 切猫不重置冷却 ------------------------------ */
import { ok, eq, freshState } from './helpers';
import { Pet } from '../assets/scripts/core/pet';
import { Shop } from '../assets/scripts/core/shop';
import { GameState } from '../assets/scripts/platform/state';

export function testHealLogic(): void {
  const state = freshState();
  const now = Date.now();

  const pet = Pet.petOf(state, state.activeCat)!;
  pet.health = 100;
  pet.sickUntil = 0;
  // 健康满 + 没生病 → 属于需要二次确认的情形
  const healthy = !Pet.isSick(pet, now) && pet.health >= Pet.maxOf(state, 'health');
  eq('健康满且没病需确认', healthy, true);

  pet.sickUntil = now + 60000;
  const healthy2 = !Pet.isSick(pet, now) && pet.health >= Pet.maxOf(state, 'health');
  eq('生病时无需确认', healthy2, false);

  pet.sickUntil = 0;
  pet.health = 60;
  const healthy3 = !Pet.isSick(pet, now) && pet.health >= Pet.maxOf(state, 'health');
  eq('健康未满无需确认', healthy3, false);

  // 用药能解除生病
  state.inventory = { '003': 2 };
  pet.sickUntil = now + 60000;
  const act = Pet.act(state, 'heal', '003', now);
  ok('用药成功', act.ok === true, JSON.stringify(act));
  eq('生病解除', pet.sickUntil, 0);
  eq('药品减一', Shop.owned(state, '003'), 1);
  eq('健康提升', Math.round(pet.health), 100);
}

export function testSwitchCat(): void {
  const state = freshState();
  const now = Date.now();

  // 让第二只猫也入住
  state.unlockedCats.push('002');
  state.pets['002'] = GameState.defaultPet(now);
  state.activeCat = '001';

  Pet.act(state, 'pet', null, now);
  const before = state.cooldowns.pet;
  state.activeCat = '002';

  eq('冷却时间戳未被切换猫改写', Pet.cooldownLeft(state, 'pet', now) > 0, true);

  const blocked = Pet.act(state, 'pet', null, now + 1000);
  ok('换猫后仍受冷却限制', blocked.ok === false && blocked.reason === 'cooldown');

  // 两只猫的状态互相独立
  state.pets['001'].mood = 20;
  state.pets['002'].mood = 90;
  eq('状态互相独立', state.pets['001'].mood, 20);
  eq('切换不影响另一只', state.pets['002'].mood, 90);
  ok('冷却锚点存在', typeof before === 'number');
}
