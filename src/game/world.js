/**
 * The rules of Scout Attack, with no page and no canvas: everything that moves,
 * hits and scores. The view draws it and index.js feeds it time and input.
 * Distances are in world units (a fixed 900 × 600 field), times in seconds.
 */

export const WIDTH = 900;
export const HEIGHT = 600;
export const SHIP_RADIUS = 20;
export const BOSS_EVERY = 5;
const START_LIVES = 3;
const MAX_LIVES = 5;
const SHIP_SPEED = 380;
const SHOT_SPEED = 760;
const SHOT_EVERY = 0.13;
const SAFE_TIME = 2;
const WAVE_PAUSE = 1.6;
/** More than this on the field and the game holds its fire: keeps every frame short. */
const MAX_ENEMY_SHOTS = 80;

/** `from`: first wave it appears in. `fires`: seconds between its shots. */
export const KINDS = Object.freeze({
  brace: { w: 28, h: 40, hp: 1, speed: 62, points: 10, from: 1 },
  comma: { w: 28, h: 26, hp: 1, speed: 125, points: 15, from: 2, chases: true },
  null: { w: 62, h: 28, hp: 3, speed: 48, points: 25, from: 3 },
  error: { w: 84, h: 30, hp: 6, speed: 34, points: 50, from: 4, fires: 2.2 },
  boss: { w: 340, h: 76, hp: 60, speed: 90, points: 500, from: Infinity, fires: 1.5 },
});
const COMMON = Object.keys(KINDS).filter((kind) => KINDS[kind].from < Infinity);
/** The boss breaks twice before it falls; each piece lost leaves it narrower. */
const BOSS_WIDTHS = [340, 240, 150];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Drop the entries that `keep` rejects, in place: no new array per frame. */
function prune(list, keep) {
  let kept = 0;
  for (const item of list) if (keep(item)) list[kept++] = item;
  list.length = kept;
}

/**
 * @typedef {{
 *   left: boolean, right: boolean, up: boolean, down: boolean, fire: boolean,
 *   aim: { x: number, y: number }|null,
 * }} Input `aim` is where the pointer is; null aims at the nearest enemy.
 */

/** @param {{ random?: () => number }} [options] */
export function createWorld({ random = Math.random } = {}) {
  const ship = { x: WIDTH / 2, y: HEIGHT - 70, angle: -Math.PI / 2, safe: SAFE_TIME, reload: 0 };
  const world = {
    ship,
    enemies: [],
    shots: [],
    enemyShots: [],
    /** What broke since the view last looked: { x, y, kind }. The view empties it. */
    hits: [],
    score: 0,
    lives: START_LIVES,
    wave: 0,
    /** Time left of the pause that announces a wave. */
    pause: 0,
    over: false,
    step,
  };
  let toSpawn = 0;
  let spawnIn = 0;

  const isBossWave = () => world.wave % BOSS_EVERY === 0;

  function add(kind, x, y) {
    const { w, h, hp, fires = 0 } = KINDS[kind];
    const enemy = { kind, x, y, w, h, hp, maxHp: hp, age: random() * 6, reload: fires, flash: 0, broken: 0, dir: 1 };
    world.enemies.push(enemy);
    return enemy;
  }

  function nextWave() {
    world.wave += 1;
    world.pause = WAVE_PAUSE;
    spawnIn = 0;
    toSpawn = isBossWave() ? 1 : 5 + world.wave * 2;
  }

  function spawn() {
    toSpawn -= 1;
    if (isBossWave()) {
      const boss = add('boss', WIDTH / 2, -50);
      boss.hp = boss.maxHp = KINDS.boss.hp + 20 * (world.wave / BOSS_EVERY - 1);
      return;
    }
    const kinds = COMMON.filter((kind) => KINDS[kind].from <= world.wave);
    // Squared, so the tougher kinds at the end of the list come less often.
    const kind = kinds[Math.floor(random() ** 1.6 * kinds.length)];
    const margin = KINDS[kind].w;
    add(kind, margin + random() * (WIDTH - margin * 2), -30);
    spawnIn = Math.max(0.28, 1 - world.wave * 0.05);
  }

  function shootAtShip(enemy, count) {
    const aim = Math.atan2(ship.y - enemy.y, ship.x - enemy.x);
    for (let i = 0; i < count && world.enemyShots.length < MAX_ENEMY_SHOTS; i += 1) {
      const angle = aim + (i - (count - 1) / 2) * 0.24;
      world.enemyShots.push({ x: enemy.x, y: enemy.y, vx: Math.cos(angle) * 210, vy: Math.sin(angle) * 210 });
    }
  }

  function moveShip(dt, input) {
    let dx = Number(input.right) - Number(input.left);
    let dy = Number(input.down) - Number(input.up);
    if (dx && dy) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    ship.x = clamp(ship.x + dx * SHIP_SPEED * dt, SHIP_RADIUS, WIDTH - SHIP_RADIUS);
    ship.y = clamp(ship.y + dy * SHIP_SPEED * dt, HEIGHT * 0.4, HEIGHT - SHIP_RADIUS - 8);
    ship.safe = Math.max(0, ship.safe - dt);
    ship.reload = Math.max(0, ship.reload - dt);
    const target = input.aim ?? nearest();
    ship.angle = target ? Math.atan2(target.y - ship.y, target.x - ship.x) : -Math.PI / 2;
    if (!input.fire || ship.reload > 0) return;
    ship.reload = SHOT_EVERY;
    const x = Math.cos(ship.angle);
    const y = Math.sin(ship.angle);
    world.shots.push({ x: ship.x + x * 30, y: ship.y + y * 30, vx: x * SHOT_SPEED, vy: y * SHOT_SPEED });
  }

  function nearest() {
    let best = null;
    let bestDistance = Infinity;
    for (const enemy of world.enemies) {
      const distance = (enemy.x - ship.x) ** 2 + (enemy.y - ship.y) ** 2;
      if (distance < bestDistance) [best, bestDistance] = [enemy, distance];
    }
    return best;
  }

  function moveEnemy(enemy, dt) {
    const { speed, fires, chases } = KINDS[enemy.kind];
    enemy.age += dt;
    enemy.flash = Math.max(0, enemy.flash - dt);
    if (enemy.kind === 'boss') {
      enemy.y = Math.min(90, enemy.y + 70 * dt);
      enemy.x += enemy.dir * speed * (1 + enemy.broken * 0.5) * dt;
      if (enemy.x < enemy.w / 2 + 10) enemy.dir = 1;
      if (enemy.x > WIDTH - enemy.w / 2 - 10) enemy.dir = -1;
    } else {
      enemy.y += speed * Math.min(2, 1 + world.wave * 0.04) * dt;
      enemy.x += chases ? clamp(ship.x - enemy.x, -70, 70) * dt : Math.sin(enemy.age * 2) * 28 * dt;
      // One that gets past comes back from the top: a wave ends when all are gone.
      if (enemy.y > HEIGHT + 30) enemy.y = -30;
    }
    if (!fires || enemy.y < 0 || enemy.y > HEIGHT * 0.7) return;
    enemy.reload -= dt;
    if (enemy.reload > 0) return;
    enemy.reload = fires;
    shootAtShip(enemy, enemy.kind === 'boss' ? 3 + enemy.broken * 2 : 1);
  }

  function damage(enemy) {
    enemy.hp -= 1;
    enemy.flash = 0.06;
    if (enemy.hp <= 0) {
      world.score += KINDS[enemy.kind].points;
      world.hits.push({ x: enemy.x, y: enemy.y, kind: enemy.kind });
      if (enemy.kind !== 'boss') return;
      world.lives = Math.min(MAX_LIVES, world.lives + 1);
      for (let i = 0; i < 6; i += 1) add('brace', enemy.x + (i - 2.5) * 45, enemy.y);
      return;
    }
    if (enemy.kind !== 'boss') return;
    const broken = Math.min(2, Math.floor((1 - enemy.hp / enemy.maxHp) * 3));
    if (broken === enemy.broken) return;
    enemy.broken = broken;
    enemy.w = BOSS_WIDTHS[broken];
    world.hits.push({ x: enemy.x, y: enemy.y, kind: 'boss' });
    for (let i = 0; i < 4; i += 1) add('comma', enemy.x + (i - 1.5) * 60, enemy.y + 30);
  }

  /** Whether a point is on the enemy, grown by `reach` on every side. */
  const touches = (enemy, { x, y }, reach) =>
    Math.abs(x - enemy.x) < enemy.w / 2 + reach && Math.abs(y - enemy.y) < enemy.h / 2 + reach;

  function shipHit() {
    world.lives -= 1;
    world.hits.push({ x: ship.x, y: ship.y, kind: 'ship' });
    world.enemyShots.length = 0;
    ship.safe = SAFE_TIME;
    if (world.lives <= 0) world.over = true;
  }

  const onField = ({ x, y }) => x > -20 && x < WIDTH + 20 && y > -20 && y < HEIGHT + 20;

  /** @param {number} dt @param {Input} input */
  function step(dt, input) {
    if (world.over) return;
    moveShip(dt, input);
    for (const shot of world.shots) {
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
    }
    for (const shot of world.enemyShots) {
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
    }
    for (const enemy of world.enemies) moveEnemy(enemy, dt);

    prune(world.shots, (shot) => {
      if (!onField(shot)) return false;
      const enemy = world.enemies.find((one) => one.hp > 0 && touches(one, shot, 4));
      if (enemy) damage(enemy);
      return !enemy;
    });
    prune(world.enemies, (enemy) => enemy.hp > 0);
    prune(world.enemyShots, onField);

    if (ship.safe === 0) {
      const near = (shot) => (shot.x - ship.x) ** 2 + (shot.y - ship.y) ** 2 < (SHIP_RADIUS + 2) ** 2;
      if (world.enemyShots.some(near) || world.enemies.some((enemy) => touches(enemy, ship, SHIP_RADIUS * 0.7))) shipHit();
    }

    if (world.pause > 0) {
      world.pause = Math.max(0, world.pause - dt);
    } else if (toSpawn > 0) {
      spawnIn -= dt;
      if (spawnIn <= 0) spawn();
    } else if (world.enemies.length === 0) {
      nextWave();
    }
  }

  nextWave();
  return world;
}
