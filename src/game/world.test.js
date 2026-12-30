import { describe, expect, it } from 'vitest';
import { createWorld, HEIGHT, KINDS, SHIP_RADIUS, WIDTH } from './world.js';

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

/** An empty field, past the announcement of the wave and the safe time. */
function quiet() {
  const world = createWorld({ random: seeded() });
  run(world, 2.1);
  world.enemies.length = 0;
  world.hits.length = 0;
  return world;
}

function place(world, kind, x, y, extra = {}) {
  const { w, h, hp } = KINDS[kind];
  const enemy = { kind, x, y, w, h, hp, maxHp: hp, age: 0, reload: 99, flash: 0, broken: 0, dir: 1, ...extra };
  world.enemies.push(enemy);
  return enemy;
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

describe('shots', () => {
  it('break an enemy, score it once and leave with it', () => {
    const world = quiet();
    place(world, 'brace', world.ship.x, world.ship.y - 120);
    run(world, 0.4, { ...idle, fire: true });
    expect(world.score).toBe(KINDS.brace.points);
    expect(world.hits).toMatchObject([{ kind: 'brace' }]);
  });

  it('take as many hits as the enemy has', () => {
    const world = quiet();
    const enemy = place(world, 'error', world.ship.x, 200);
    world.shots.push({ x: enemy.x, y: enemy.y, vx: 0, vy: 0 });
    world.step(STEP, idle);
    expect(enemy.hp).toBe(KINDS.error.hp - 1);
    expect(world.shots).toHaveLength(0);
    expect(world.score).toBe(0);
  });

  it('are dropped once off the field', () => {
    const world = quiet();
    run(world, 20, { ...idle, fire: true, aim: { x: 0, y: 0 } });
    expect(world.shots.length).toBeLessThan(15);
  });
});

describe('lives', () => {
  it('goes down one per hit, with a safe moment after it', () => {
    const world = quiet();
    place(world, 'error', world.ship.x, world.ship.y);
    run(world, 0.5);
    expect(world.lives).toBe(2);
    expect(world.ship.safe).toBeGreaterThan(0);
  });

  it('ends the game at zero and then nothing moves', () => {
    const world = quiet();
    world.lives = 1;
    world.enemyShots.push({ x: world.ship.x, y: world.ship.y, vx: 0, vy: 0 });
    world.step(STEP, idle);
    expect(world.over).toBe(true);
    const { x } = world.ship;
    run(world, 1, { ...idle, left: true });
    expect(world.ship.x).toBe(x);
  });
});

describe('waves', () => {
  it('brings back from the top an enemy that got past', () => {
    const world = quiet();
    world.ship.x = 60;
    const enemy = place(world, 'brace', 700, HEIGHT + 29);
    run(world, 0.1);
    expect(enemy.y).toBeLessThan(0);
  });

  it('starts the next one when the field is clear', () => {
    const world = quiet();
    for (let i = 0; i < 3000 && world.wave === 1; i += 1) {
      world.enemies.length = 0;
      world.step(STEP, idle);
    }
    expect(world.wave).toBe(2);
    expect(world.pause).toBeGreaterThan(0);
  });

  it('has a boss on the fifth, alone', () => {
    const world = quiet();
    for (let i = 0; i < 20000 && world.wave < 5; i += 1) {
      world.enemies.length = 0;
      world.step(STEP, idle);
    }
    run(world, 2);
    expect(world.enemies.map(({ kind }) => kind)).toEqual(['boss']);
  });
});

describe('boss', () => {
  it('breaks into commas twice, and into braces at the end, for a life', () => {
    const world = quiet();
    world.ship.safe = 60;
    const boss = place(world, 'boss', 450, 90);
    const count = (kind) => world.enemies.filter((enemy) => enemy.kind === kind).length;
    const hit = () => {
      world.shots.push({ x: boss.x, y: boss.y, vx: 0, vy: 0 });
      world.step(STEP, idle);
    };
    while (boss.hp > boss.maxHp / 2) hit();
    expect([boss.broken, count('comma')]).toEqual([1, 4]);
    expect(boss.w).toBeLessThan(KINDS.boss.w);
    while (boss.hp > 0) hit();
    expect(world.enemies).not.toContain(boss);
    expect(count('comma')).toBe(8);
    expect(count('brace')).toBeGreaterThanOrEqual(6);
    expect(world.lives).toBe(4);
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
  expect(world.wave).toBeGreaterThan(5);
  expect(most).toBeLessThan(200);
});
