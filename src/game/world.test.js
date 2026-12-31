import { describe, expect, it } from 'vitest';
import bossesAtlas from './assets/bosses.json';
import enemiesAtlas from './assets/enemies.json';
import fxAtlas from './assets/fx.json';
import { ENEMIES, hpFor, LAST_LEVEL, LEVELS, POWERUPS, WEAPONS, restartLevel, spriteName, weaponFor } from './levels.js';
import itemsAtlas from './assets/items.json';
import { hurt, leave, reward, slotsAt, spriteOf, take } from './items.js';
import { createEnemy, createWorld, FORMATIONS, HEIGHT, SHIP_RADIUS, WIDTH } from './world.js';

const STEP = 1 / 60;
const idle = { left: false, right: false, up: false, down: false, fire: false, aim: null };

/** Always the same game for the same seed. */
function seeded(seed = 1) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

function run(world, seconds, input = idle) {
  for (let i = 0; i < seconds * 60; i += 1) world.step(STEP, input);
}

/** An empty field with its wave already counted, past the safe time. */
function quiet(options) {
  const world = createWorld({ random: seeded(), ...options });
  run(world, 1.7);
  world.ship.safe = 0;
  world.enemies.length = 0;
  world.enemyShots.length = 0;
  world.hits.length = 0;
  return world;
}

function place(world, type, x, y, extra = {}) {
  const enemy = { ...createEnemy(type, world.level, x, y), ...extra };
  world.enemies.push(enemy);
  return enemy;
}

function hit(world, enemy, damage = 1) {
  world.shots.push({ x: enemy.x, y: enemy.y, vx: 0, vy: 0, damage });
  world.step(STEP, idle);
}

/** Clear the field until the game reaches `level`. */
function reach(world, level) {
  for (let i = 0; i < 100_000 && world.level < level && !world.over; i += 1) {
    world.enemies.length = 0;
    world.lives = 3;
    world.step(STEP, idle);
  }
}

describe('ship', () => {
  it('moves with the input and stays on the field', () => {
    const world = quiet();
    run(world, 5, { ...idle, right: true, down: true });
    expect(world.ship.x).toBe(WIDTH - SHIP_RADIUS);
    expect(world.ship.y).toBeLessThan(HEIGHT);
  });

  it('is not faster in diagonal', () => {
    const [straight, diagonal] = [quiet(), quiet()];
    const from = { ...straight.ship };
    run(straight, 0.2, { ...idle, up: true });
    run(diagonal, 0.2, { ...idle, up: true, left: true });
    const distance = ({ ship }) => Math.hypot(ship.x - from.x, ship.y - from.y);
    expect(distance(diagonal)).toBeCloseTo(distance(straight), 5);
  });

  it('turns the needle to the pointer, or to the nearest enemy without one', () => {
    const world = quiet();
    world.step(STEP, { ...idle, aim: { x: world.ship.x + 100, y: world.ship.y } });
    expect(world.ship.angle).toBeCloseTo(0);
    place(world, 'null', world.ship.x - 200, world.ship.y);
    place(world, 'null', world.ship.x, 40);
    world.step(STEP, idle);
    expect(Math.abs(world.ship.angle)).toBeGreaterThan(3);
  });
});

describe('aim without a pointer', () => {
  it('points ahead of a moving enemy, where a slow shot will meet it', () => {
    const world = quiet({ startLevel: 80 });
    world.ship.safe = 60;
    const enemy = place(world, 'array', 200, 150);
    run(world, 0.1);
    const straight = Math.atan2(enemy.y - world.ship.y, enemy.x - world.ship.x);
    // It falls left of the ship, so ahead of it is lower: the needle leans further left.
    expect(Math.abs(world.ship.angle)).toBeGreaterThan(Math.abs(straight) + 0.02);
  });
});

describe('shots', () => {
  it('break an enemy, score it once and leave with it', () => {
    const world = quiet();
    place(world, 'object', world.ship.x, world.ship.y - 120);
    run(world, 0.8, { ...idle, fire: true });
    expect(world.score).toBe(ENEMIES.object.points);
    expect(world.hits).toMatchObject([{ type: 'object' }]);
  });

  it('take as many hits as the enemy has', () => {
    const world = quiet();
    const enemy = place(world, 'array', 450, 200);
    hit(world, enemy);
    expect(enemy.hp).toBe(hpFor('array', 0) - 1);
    expect(world.shots).toHaveLength(0);
    expect(world.score).toBe(0);
  });

  it('follow the weapon of the level', () => {
    for (const level of [0, 15, 20]) {
      const world = quiet({ startLevel: level });
      world.step(STEP, { ...idle, fire: true });
      expect(world.shots).toHaveLength(weaponFor(level).projectiles);
      expect(world.shots[0]).toMatchObject({ damage: weaponFor(level).damage, look: weaponFor(level).projectile });
    }
  });

  it('are dropped once off the field', () => {
    const world = quiet();
    run(world, 20, { ...idle, fire: true, aim: { x: 0, y: 0 } });
    expect(world.shots.length).toBeLessThan(15);
  });
});

describe('weapon families', () => {
  /** A world with the weapon of `level` and three enemies in a column above the ship. */
  function column(level, type = 'array') {
    const world = quiet({ startLevel: level });
    world.ship.safe = 600;
    const row = [320, 220, 120].map((y) => place(world, type, world.ship.x, y, { hp: 1000, maxHp: 1000 }));
    return { world, row };
  }
  const hurt = (row) => row.filter((enemy) => enemy.hp < enemy.maxHp).length;
  /** One volley, then time for it to fly, with the enemies where they are. */
  function volley(world, seconds = 1) {
    const where = world.enemies.map(({ x, y }) => [x, y]);
    world.step(STEP, { ...idle, fire: true, aim: { x: world.ship.x, y: 0 } });
    for (let i = 0; i < seconds * 60; i += 1) {
      world.step(STEP, { ...idle, aim: { x: world.ship.x, y: 0 } });
      world.enemies.forEach((enemy, at) => ([enemy.x, enemy.y] = where[at]));
    }
  }

  it('stops at the first enemy with a plain shot', () => {
    const { world, row } = column(0);
    volley(world);
    expect(hurt(row)).toBe(1);
  });

  it('goes through all of them, once each, with Regex', () => {
    const { world, row } = column(30);
    volley(world);
    for (const enemy of row) expect(enemy.maxHp - enemy.hp).toBeCloseTo(weaponFor(30).damage);
  });

  it('turns missiles towards an enemy that is aside, with Arrow', () => {
    const world = quiet({ startLevel: 40 });
    world.ship.safe = 600;
    const enemy = place(world, 'array', 150, 200, { hp: 1000, maxHp: 1000 });
    volley(world, 2);
    expect(enemy.hp).toBeLessThan(enemy.maxHp);
  });

  it('holds a ray on the first enemy, at the rate of the weapon, with Stream', () => {
    const { world, row } = column(50);
    run(world, 0.95, { ...idle, fire: true, aim: { x: world.ship.x, y: 0 } });
    expect(world.shots).toHaveLength(0);
    expect(hurt(row)).toBe(1);
    expect((row[0].maxHp - row[0].hp) / weaponFor(50).damage).toBeCloseTo(10, -0.5);
    expect(world.beam.length).toBeLessThan(world.ship.y - row[0].y);
    world.step(STEP, idle);
    expect(world.beam).toBeNull();
  });

  it('erases enemy shots and reaches two enemies, with Catch', () => {
    const { world, row } = column(60);
    world.enemyShots.push({ x: world.ship.x + 20, y: 420, vx: 0, vy: 0 });
    volley(world);
    expect(world.enemyShots).toHaveLength(0);
    expect(hurt(row)).toBe(2);
  });

  it('jumps to enemies close by, with Fork', () => {
    const { world, row } = column(70);
    volley(world);
    expect(hurt(row)).toBe(3);
  });

  it('hurts what is around where it bursts, with Minify', () => {
    const { world, row } = column(80);
    const beside = place(world, 'array', row[0].x + 90, row[0].y, { hp: 1000, maxHp: 1000 });
    volley(world);
    expect(hurt([beside, row[0]])).toBe(2);
    expect(hurt([row[2]])).toBe(0);
  });

  it('drags enemies in, but not a boss, with GC', () => {
    const world = quiet({ startLevel: 90 });
    world.ship.safe = 600;
    const near = place(world, 'array', world.ship.x + 100, 300, { hp: 1000, maxHp: 1000 });
    const boss = place(world, 'syntax_error', world.ship.x - 140, 110, { hp: 1000, maxHp: 1000, dir: 0 });
    run(world, 1.2, { ...idle, fire: true, aim: { x: world.ship.x, y: 0 } });
    expect(near.hp).toBeLessThan(near.maxHp);
    expect(boss.x).toBe(world.ship.x - 140);
  });

  it('never drags an enemy down on the ship, with GC', () => {
    const world = quiet({ startLevel: 90 });
    const enemy = place(world, 'array', world.ship.x + 60, 330, { hp: 1000, maxHp: 1000 });
    for (let i = 0; i < 40; i += 1) {
      world.step(STEP, { ...idle, fire: true, aim: { x: world.ship.x, y: 0 } });
    }
    // Falling on its own, it is still well above the ship.
    expect(enemy.y).toBeLessThan(world.ship.y - 100);
  });
});

describe('enemies', () => {
  it('can only hurt `true` while it shows `false`', () => {
    const world = quiet({ startLevel: 8 });
    const enemy = place(world, 'true', 450, 200);
    hit(world, enemy);
    expect([enemy.hp, spriteName(enemy, 8)]).toEqual([enemy.maxHp, 'false_t0']);
    hit(world, enemy);
    expect([enemy.hp, spriteName(enemy, 8)]).toEqual([enemy.maxHp - 1, 'true_t0']);
  });

  it('break the boss in the three phases of the configuration', () => {
    const world = quiet({ startLevel: 9 });
    world.ship.safe = 600;
    const boss = place(world, 'boss_root', 450, 100);
    const seen = [boss.phase];
    const widths = [boss.w];
    while (boss.hp > 0) {
      hit(world, boss);
      if (boss.phase !== seen.at(-1)) {
        seen.push(boss.phase);
        widths.push(boss.w);
      }
    }
    expect(seen).toEqual([0, 1, 2]);
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
    expect(world.enemies).not.toContain(boss);
  });

  it('fire one at a time, at the interval of the level', () => {
    const world = quiet();
    world.ship.safe = 600;
    place(world, 'array', 200, 100);
    place(world, 'array', 700, 100);
    run(world, LEVELS[0].fireIntervalSeconds + 0.1);
    expect(world.enemyShots).toHaveLength(1);
  });

  it('come in as a whole wave, soon, keeping its formation', () => {
    const world = createWorld({ random: seeded() });
    run(world, 1.7);
    const shape = () => world.enemies.map((enemy) => Math.round(enemy.y - world.enemies[0].y));
    const before = shape();
    run(world, 1.2);
    expect(shape()).toEqual(before);
    expect(Math.min(...world.enemies.map((enemy) => enemy.y))).toBeGreaterThan(0);
  });

  it('come back from the top after getting past', () => {
    const world = quiet();
    world.ship.x = 60;
    const enemy = place(world, 'object', 700, HEIGHT + 29);
    run(world, 0.1);
    expect(enemy.y).toBeLessThan(0);
  });
});

describe('lives', () => {
  it('goes down one per hit, with a safe moment after it', () => {
    const world = quiet();
    place(world, 'array', world.ship.x, world.ship.y);
    run(world, 0.5);
    expect(world.lives).toBe(2);
    expect(world.ship.safe).toBeGreaterThan(0);
  });

  it('ends the game at zero and then nothing moves', () => {
    const world = quiet();
    world.lives = 1;
    world.enemyShots.push({ x: world.ship.x, y: world.ship.y, vx: 0, vy: 0 });
    world.step(STEP, idle);
    expect([world.over, world.won]).toEqual([true, false]);
    const { x } = world.ship;
    run(world, 1, { ...idle, left: true });
    expect(world.ship.x).toBe(x);
  });
});

describe('levels', () => {
  it('go from 0, wave after wave, with the weapon of each', () => {
    const world = createWorld({ random: seeded() });
    expect(world.level).toBe(0);
    reach(world, 10);
    run(world, 1.5);
    expect([world.level, world.weapon.id]).toEqual([10, 'split_mk1']);
  });

  it('appear with the enemies of the wave', () => {
    const world = createWorld({ random: seeded() });
    run(world, 1.7);
    const [{ enemies }] = LEVELS[0].waves;
    expect(world.enemies).toHaveLength(enemies.reduce((sum, { count }) => sum + count, 0));
  });

  it('give a life back after a boss, up to the slots', () => {
    const world = quiet({ startLevel: 9 });
    world.lives = 1;
    for (let i = 0; i < 2000 && world.level === 9; i += 1) {
      world.enemies.length = 0;
      world.step(STEP, idle);
    }
    run(world, 1.5);
    expect([world.level, world.lives]).toEqual([10, 2]);
  });

  it('are won after the last one', () => {
    const world = createWorld({ random: seeded(), startLevel: LAST_LEVEL });
    reach(world, Infinity);
    expect([world.over, world.won, world.level]).toEqual([true, true, LAST_LEVEL]);
  });

  it('start again at the first of the ten reached', () => {
    expect([0, 9, 10, 57, 99].map(restartLevel)).toEqual([0, 0, 10, 50, 90]);
  });

  it('only name formations, enemies and sprites that exist', () => {
    const frames = { ...enemiesAtlas.frames, ...bossesAtlas.frames };
    const missing = new Set();
    for (const { level, waves } of LEVELS) {
      for (const { formation, enemies } of waves) {
        if (!FORMATIONS[formation]) missing.add(formation);
        for (const { type } of enemies) {
          const { phases = [0], alternateSprite } = ENEMIES[type];
          for (const flipped of alternateSprite ? [false, true] : [false]) {
            for (let phase = 0; phase < phases.length; phase += 1) {
              for (const frame of [0, 1, 'hit']) {
                const name = `${spriteName({ type, flipped, phase }, level)}_${frame}`;
                if (!frames[name]) missing.add(name);
              }
            }
          }
        }
      }
      if (!fxAtlas.frames[weaponFor(level).projectile]) missing.add(weaponFor(level).projectile);
    }
    for (const look of ['brace', 'comma', 'quote', 'one', 'zero']) {
      if (!fxAtlas.frames[`enemy_shot_${look}`]) missing.add(look);
    }
    expect([...missing]).toEqual([]);
  });
});

describe('items', () => {
  const helpers = { isBoss: (enemy) => enemy.type === 'boss_root', damage: () => {} };

  it('gives a life for four fragments, and points when lives are full', () => {
    const world = quiet();
    take(world, 'life_fragment', helpers);
    expect([world.fragments, world.score]).toEqual([0, 100]);
    world.lives = 1;
    for (let i = 0; i < 4; i += 1) take(world, 'life_fragment', helpers);
    expect([world.lives, world.fragments]).toEqual([2, 0]);
  });

  it('never gives more lives than slots, nor more than six slots', () => {
    const world = quiet();
    for (let i = 0; i < 9; i += 1) take(world, 'life_container', helpers);
    take(world, 'life_heart', helpers);
    expect([world.lives, world.slots, world.score]).toEqual([6, 6, 500]);
  });

  it('keeps the slots of the levels before the one it starts at', () => {
    expect([0, 19, 20, 40, 99].map(slotsAt)).toEqual([3, 3, 4, 5, 6]);
  });

  it('revives once with the rollback', () => {
    const world = quiet();
    take(world, 'life_rollback', helpers);
    world.lives = 1;
    expect(hurt(world, 2)).toBe(3);
    expect([world.lives, world.rollback, world.over]).toEqual([2, false, false]);
    world.lives = 1;
    hurt(world, 2);
    expect(world.over).toBe(true);
  });

  it('takes three hits with the shield before a life', () => {
    const world = quiet();
    take(world, 'shield', helpers);
    for (let i = 0; i < 3; i += 1) hurt(world, 2);
    expect([world.lives, world.shield, world.power.shield]).toEqual([3, 0, undefined]);
    hurt(world, 2);
    expect(world.lives).toBe(2);
  });

  it('keeps the weapon after losing a life', () => {
    const world = quiet();
    take(world, 'weapon_gc_mk2', helpers);
    hurt(world, 2);
    expect(world.weapon).toBe(WEAPONS.get('gc_mk2'));
  });

  it('drops only the power-ups already unlocked', () => {
    const world = quiet({ startLevel: 3 });
    const rolls = [0.99, 0, 0.99];
    leave(world, { x: 100, y: 100 }, () => rolls.shift());
    expect(world.items.map(({ id }) => id)).toEqual(['rapid']);
  });

  it('are taken by touching them, or gone after a while', () => {
    const world = quiet();
    world.items.push({ id: 'double', x: world.ship.x, y: world.ship.y, life: 8 }, { id: 'slow', x: 30, y: 100, life: 8 });
    run(world, 9);
    expect(world.items).toEqual([]);
    expect(Object.keys(world.power)).toEqual(['double']);
    run(world, 4);
    expect(world.power).toEqual({});
  });

  it('doubles the points and the rate of fire', () => {
    const world = quiet();
    take(world, 'double', helpers);
    take(world, 'rapid', helpers);
    hit(world, place(world, 'object', 450, 200), 99);
    expect(world.score).toBe(ENEMIES.object.points * 2);
    world.ship.reload = 0;
    world.step(STEP, { ...idle, fire: true });
    expect(world.ship.reload).toBeCloseTo(0.125);
  });

  it('freezes the enemies, and the bosses only half', () => {
    const world = quiet({ startLevel: 40 });
    world.ship.safe = 60;
    const enemy = place(world, 'array', 200, 100);
    const boss = place(world, 'syntax_error', 450, 110);
    take(world, 'freeze', helpers);
    run(world, 1);
    expect([enemy.x, enemy.y]).toEqual([200, 100]);
    expect(boss.x).not.toBe(450);
  });

  it('bombs the common enemies, `true` included, and bites the bosses', () => {
    const world = quiet({ startLevel: 10 });
    const enemy = place(world, 'true', 200, 200);
    const boss = place(world, 'boss_root', 450, 100);
    world.items.push({ id: 'bomb', x: world.ship.x, y: world.ship.y, life: 8 });
    world.step(STEP, idle);
    expect(world.enemies).not.toContain(enemy);
    expect(boss.hp).toBeCloseTo(boss.maxHp * 0.8);
  });

  it('send a drone to fire while it lasts', () => {
    const world = quiet();
    place(world, 'array', 450, 200);
    take(world, 'drone', helpers);
    world.step(STEP, idle);
    expect(world.shots).toHaveLength(1);
  });

  it('gives a life to a ship with one left after two levels without any', () => {
    const world = quiet();
    world.lives = 1;
    reward(world);
    expect(world.items).toEqual([]);
    reward(world);
    expect(world.items).toMatchObject([{ id: 'life_heart', homing: true }]);
  });

  it('all have a sprite', () => {
    const ids = [...POWERUPS.map(({ id }) => id), ...LEVELS.flatMap(({ guaranteedDrops }) => guaranteedDrops), 'life_fragment'];
    expect(ids.filter((id) => !itemsAtlas.frames[`${spriteOf(id)}_0`])).toEqual([]);
  });
});

it('stays small through a long game', () => {
  const world = createWorld({ random: seeded(7) });
  let most = 0;
  for (let i = 0; i < 60 * 240; i += 1) {
    world.lives = 3;
    world.hits.length = 0;
    world.step(STEP, { ...idle, fire: true, left: i % 240 < 120, right: i % 240 >= 120 });
    most = Math.max(most, world.enemies.length + world.shots.length + world.enemyShots.length);
  }
  expect(world.level).toBeGreaterThan(3);
  expect(most).toBeLessThan(200);
});
