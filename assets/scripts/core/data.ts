/**
 * 数据层：设计表 + 全局可调参数。
 * 由旧 web 版 js/data.js 逐值迁移（数值/文案/字段名未改），仅去掉 IIFE 外壳并加类型标注。
 *
 * 约定：
 *  - 消耗品（food / medicine / toy）consumable:true，无限供应，买进 inventory，用一次减一
 *  - 永久品（clothes）consumable:false，limited 库存，买进 wardrobe
 *  - effects 为 [{stat, add|mul}]，由 pet.ts / decor.ts 统一解释
 */
import type { CatGameDataShape } from './types';

export const CatGameData: CatGameDataShape = {
  config: {
    STAMINA_MAX: 100,
    STAMINA_REGEN_MS: 60 * 1000,

    // 棋盘 7 列 × 9 行（竖版），格子保持正方形
    BOARD_COLS: 7,
    BOARD_ROWS: 9,
    EMPTY_THRESHOLD: 14,
    TILT_EXISTING_FACTOR: 3,
    TILT_NEW_FACTOR: 0.35,
    ORDERS_VISIBLE: 3,

    // 棋子配色：按棋子 uid 派生，同词条的中英文不再同色
    TILE_PALETTE: 8,

    /* ---------------- 商店 / 背包 ---------------- */
    SHOP_MAX_QTY: 99,      // 单次购买上限
    INVENTORY_MAX: 9999,   // 背包单种物品堆叠上限

    /* ---------------- 养成 / 交互 ---------------- */
    STAT_MAX: { satiety: 100, mood: 100, health: 100 },

    // 状态衰减：每多少毫秒掉 1 点
    STAT_DECAY_MS: { satiety: 120000, mood: 180000, health: 300000 },
    // 结算粒度：不足一个粒度的时间差留到下次，避免每秒 tick 时余数被丢弃
    STAT_TICK_MS: 60000,

    HEALTH_DECAY_SATIETY: 20,
    SICK_SATIETY: 20,
    SICK_AFTER_MS: 1800000,
    SICK_CHANCE: 0.3,
    SICK_DURATION_MS: 7200000,
    // 只有补算时间差小于该值时才做疾病判定（离线期间不判定）
    SICK_ACTIVE_WINDOW_MS: 600000,

    BOND_PER_LEVEL: 20,
    BOND_MAX_LEVEL: 10,
    BOND_BONUS_PER_LEVEL: 0.05,

    HEART_MOOD_HIGH: 70,
    EXPR_HAPPY_MOOD: 85,   // 高于此值才显示「开心」表情，避免初始就笑
    HEART_MOOD_LOW: 30,
    HEART_SATIETY_LOW: 30,
    HEART_MUL_GOOD: 1.2,
    HEART_MUL_BAD: 0.6,
    HEART_MUL_SICK: 0.5,
    HEART_MUL_WEAK_HEALTH: 0.7,
    HEALTH_WEAK: 40,

    HEART_TICK_MS: 180000,
    HEART_TICK_AMOUNT: 2,
    HEART_TICK_MIN_SATIETY: 60,
    HEART_TICK_MIN_MOOD: 60,

    ACT_COOLDOWN_MS: { pet: 30000, brush: 60000 },
    PLAY_COST_STAMINA: 0,
    // 凹槽顺序即装饰页的分组顺序；bg 是猫咪房间背景
    DECOR_SLOTS: ['bg', 'floor', 'wall', 'toy'],
    // 背景图层做成画面上固定的一层，不参与装饰摆件定位
    BACKGROUND_SLOT: 'bg',
    BACKGROUND_DEFAULT: 'home'
  },

  wordlist: [
    { id: 'w01', zh: '猫', en: 'cat', weight: 5 },
    { id: 'w02', zh: '狗', en: 'dog', weight: 4 },
    { id: 'w03', zh: '鱼', en: 'fish', weight: 3 },
    { id: 'w04', zh: '牛奶', en: 'milk', weight: 2 },
    { id: 'w05', zh: '老鼠', en: 'mouse', weight: 1 }
  ],

  orders: [
    { orderID: '001', merge_needed: 2, coins_reward: 40, credit_reward: 30, tili_cost: 4 },
    { orderID: '002', merge_needed: 4, coins_reward: 80, credit_reward: 30, tili_cost: 8 },
    { orderID: '003', merge_needed: 1, coins_reward: 20, credit_reward: 30, tili_cost: 2 },
    { orderID: '004', merge_needed: 3, coins_reward: 60, credit_reward: 30, tili_cost: 6 },
    { orderID: '005', merge_needed: 2, coins_reward: 40, credit_reward: 30, tili_cost: 4 }
  ],

  /**
   * 商店表
   * consumable:true  → 无限供应，买进 inventory，用一次减一
   * consumable:false → limited 库存，买进 wardrobe，永久持有
   */
  store_items: [
    { itemID: '001', type: 'food', name: '猫粮', price: 30, num: 5, icon: 'foodBowl',
      consumable: true, restock: 'infinite', hearts: 3, bond: 1,
      effects: [{ stat: 'satiety', add: 30 }],
      desc: '日常口粮，稳定填饱肚子' },
    { itemID: '002', type: 'food', name: '猫条', price: 40, num: 5, icon: 'foodBowl',
      consumable: true, restock: 'infinite', hearts: 5, bond: 2,
      effects: [{ stat: 'satiety', add: 45 }, { stat: 'mood', add: 10 }],
      desc: '猫猫最爱的零食，吃完心情也变好' },
    { itemID: '003', type: 'medicine', name: '奥维他错', price: 50, num: 5, icon: 'medicine',
      consumable: true, restock: 'infinite', hearts: 1, bond: 1,
      effects: [{ stat: 'health', add: 50 }], cure: true,
      desc: '恢复健康，立即解除生病状态' },
    { itemID: '004', type: 'medicine', name: '蒙脱石散', price: 40, num: 5, icon: 'medicine',
      consumable: true, restock: 'infinite', hearts: 1, bond: 1,
      effects: [{ stat: 'health', add: 25 }], immuneMs: 1800000,
      desc: '提升健康，并在一段时间内免疫生病' },
    { itemID: '005', type: 'toy', name: '玩具球', price: 50, num: 5, icon: 'toyBall',
      consumable: true, restock: 'infinite', hearts: 4, bond: 2,
      effects: [{ stat: 'mood', add: 20 }],
      desc: '滚来滚去，玩一次心情大涨' },
    { itemID: '006', type: 'toy', name: '机器老鼠', price: 60, num: 5, icon: 'toyBall',
      consumable: true, restock: 'infinite', hearts: 7, bond: 3,
      effects: [{ stat: 'mood', add: 30 }],
      desc: '会跑会叫，猫猫的快乐源泉' },
    { itemID: '007', type: 'clothes', name: '粉色裙子', price: 100, num: 1, icon: 'dress',
      consumable: false, restock: 'limited', effects: [],
      desc: '给猫猫换上的第一件衣裳' },
    { itemID: '008', type: 'clothes', name: '穆夏长裙', price: 120, num: 1, icon: 'dress',
      consumable: false, restock: 'limited', effects: [],
      desc: '花纹繁复的长裙，气质款' }
  ],

  /**
   * 装饰表：猫舍「小猫装饰」tab 出售，用爱心购买。
   * slot: bg / floor / wall / toy，同凹槽同时只能装备 1 件。
   * bg 是猫咪房间背景，独立成一层铺满猫卡，不参与摆件定位；未装备时用内置 CSS 渐变兜底。
   * artKey 指向 resources/config/manifest.json 的 backgrounds 段，缺省等于 decorID。
   */
  decor_items: [
    { decorID: 'b01', name: '暖阳小屋', price: 120, icon: 'bed', slot: 'bg', artKey: 'home',
      effects: [], desc: '猫咪房间背景，铺满猫卡' },
    { decorID: 'd01', name: '猫抓板', price: 60, icon: 'scratcher', slot: 'floor',
      effects: [{ stat: 'moodMax', add: 10 }], desc: '心情上限 +10' },
    { decorID: 'd02', name: '猫窝', price: 120, icon: 'bed', slot: 'floor',
      effects: [{ stat: 'heartRate', mul: 1.2 }, { stat: 'satietyDecay', mul: 0.9 }],
      desc: '爱心 ×1.2，饱食消耗 ×0.9' },
    { decorID: 'd03', name: '毛线球', price: 80, icon: 'yarn', slot: 'toy',
      effects: [{ stat: 'playMood', add: 5 }], desc: '玩耍心情 +5' },
    { decorID: 'd04', name: '机器猫玩具', price: 100, icon: 'toyBall', slot: 'toy',
      effects: [{ stat: 'playMood', add: 8 }], desc: '玩耍心情 +8' },
    { decorID: 'd05', name: '鱼骨挂饰', price: 150, icon: 'fish', slot: 'wall',
      effects: [{ stat: 'feedSatiety', mul: 1.15 }], desc: '喂食效果 ×1.15' },
    { decorID: 'd06', name: '小鱼画框', price: 220, icon: 'fish', slot: 'wall',
      effects: [{ stat: 'bondGain', add: 1 }], desc: '互动亲密度 +1' }
  ],

  // 猫舍表：price 为领养所需信用分，num 为可领养数量
  // artKey 指向 resources/config/manifest.json 的立绘资源，缺省等于 catID
  cats_home: [
    { catID: '001', type: 'common', name: '小橘', price: 0, num: 1, icon: 'catOrange', artKey: '001' },
    { catID: '002', type: 'common', name: '煤球', price: 30, num: 1, icon: 'catBlack', artKey: '002' },
    { catID: '003', type: 'rare', name: '奶盖', price: 80, num: 1, icon: 'catCream', artKey: '003' },
    { catID: '004', type: 'epic', name: '布丁', price: 150, num: 1, icon: 'catGold', artKey: '004' }
  ]
};

/** 旧代码习惯的短别名：import { D } from './data' */
export const D = CatGameData;
