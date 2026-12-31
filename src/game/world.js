/**
 * The rules of Scout Attack, with no page and no canvas: everything that moves,
 * hits and scores. The view draws it and index.js feeds it time and input.
 * Distances are in world units (a fixed 900 × 600 field), times in seconds.
 */
import { ENEMIES, hpFor, LAST_LEVEL, LEVELS, LIVES, pointsFor, weaponFor } from './levels.js';
import { carry, hurt, leave, reward, slotsAt, wear } from './items.js';
import { beam, closest, familyOf, fire, fly, leadOf, strike } from './weapons.js';

export const WIDTH = 900;
export const HEIGHT = 600;
export const SHIP_RADIUS = 20;
const SHIP_SPEED = 380;
const ENEMY_SHOT_SPEED = 210;
/** Speed of `{`, which the speeds of the configuration are relative to. */
const ENEMY_SPEED = 62;
const SAFE_TIME = 2;
const LEVEL_PAUSE = 1.6;
const WAVE_PAUSE = 0.6;
/** A wave comes in together and fast, until its highest enemy is on screen. */
const ENTRY_SPEED = 220;
const ENTRY_Y = 40;
/** Seconds between two flashes of an enemy under constant fire. */
const FLASH_GAP = 0.25;
/** More than this on the field and the game holds its fire: keeps every frame short. */
const MAX_ENEMY_SHOTS = 80;

/** World units per pixel of the art, and the hitbox in pixels of the art. */
const COMMON = { scale: 2, hit: [22, 20] };
const SIZES = {
  syntax_error: { scale: 3, hit: [22, 20] },
  boss_root: { scale: 2, hit: [70, 54] },
};
const BOSS_HITS = [[70, 54], [40, 38], [24, 26]];

/** `sway`: [how far, how fast]. `chase`: how hard it follows the ship. */
const MOVES = {
  object: { sway: [28, 2] },
  comma: { chase: 70 },
  string: { sway: [110, 1.6] },
  colon: { sway: [80, 5] },
  true: { sway: [28, 2] },
  null: { sway: [20, 1] },
  trailing_comma: { chase: 180, from: HEIGHT * 0.25 },
};
/** Enemies that stop at `y` and go from side to side. */
const PATROLS = { syntax_error: { y: 110 }, boss_root: { y: 100 } };

const SHOT_LOOKS = { object: 'brace', comma: 'comma', trailing_comma: 'comma', string: 'quote', number: 'one' };

/** Where the `i`th of `n` enemies of a wave appears, above the field. */
const spread = (i, n) => WIDTH / 2 + (i - (n - 1) / 2) * Math.min(120, (WIDTH - 160) / Math.max(1, n - 1));
export const FORMATIONS = {
  line: (i, n) => [spread(i, n), -40],
  v: (i, n) => [spread(i, n), -40 - ((n - 1) / 2 - Math.abs(i - (n - 1) / 2)) * 45],
  zigzag: (i, n) => [spread(i, n), i % 2 ? -110 : -40],
  columns: (i) => [WIDTH / 2 + (i % 2 ? 150 : -150), -40 - Math.floor(i / 2) * 75],
  circle: (i, n) => {
    const angle = (i / n) * Math.PI * 2;
    return [WIDTH / 2 + Math.cos(angle) * 110, -150 + Math.sin(angle) * 110];
  },
  center: (i, n) => [spread(i, n), -80],
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Drop the entries that `keep` rejects, in place: no new array per frame. */
function prune(list, keep) {
  let kept = 0;
  for (const item of list) if (keep(item)) list[kept++] = item;
  list.length = kept;
}

export function createEnemy(type, level, x, y) {
  const { scale, hit } = SIZES[type] ?? COMMON;
  const hp = hpFor(type, level);
  return { type, x, y, w: hit[0] * scale, h: hit[1] * scale, scale, hp, maxHp: hp, age: 0, entering: 0, flash: 0, flashed: -1, phase: 0, flipped: false, dir: 1 };
}

/**
 * @typedef {{
 *   left: boolean, right: boolean, up: boolean, down: boolean, fire: boolean,
 *   aim: { x: number, y: number }|null,
 * }} Input `aim` is where the pointer is; null aims at the nearest enemy.
 */

/** @param {{ random?: () => number, startLevel?: number }} [options] */
export function createWorld({ random = Math.random, startLevel = 0 } = {}) {
  const ship = { x: WIDTH / 2, y: HEIGHT - 70, angle: -Math.PI / 2, safe: SAFE_TIME, reload: 0 };
  const world = {
    ship,
    enemies: [],
    shots: [],
    enemyShots: [],
    /** The ray of the stream while it fires, the arcs of the chain and the explosions. */
    beam: null,
    arcs: [],
    blasts: [],
    /** What broke since the view last looked: { x, y, type }. The view empties it. */
    hits: [],
    score: 0,
    lives: slotsAt(startLevel),
    slots: slotsAt(startLevel),
    /** Falling items; fragments of a life, the saved rollback and the shield left. */
    items: [],
    fragments: 0,
    rollback: false,
    shield: 0,
    /** Seconds left of each power-up in effect, by id, and the drone while it flies. */
    power: {},
    drone: null,
    /** What was just taken, for the view to name it. */
    notice: null,
    gotLife: false,
    dryLevels: 0,
    width: WIDTH,
    height: HEIGHT,
    level: startLevel,
    weapon: weaponFor(startLevel),
    /** Waves of the level that have appeared. */
    wave: 0,
    /** Time left before the next wave. */
    pause: LEVEL_PAUSE,
    over: false,
    won: false,
    step,
  };
  let fireIn = LEVELS[startLevel].fireIntervalSeconds;

  function spawnWave() {
    const { waves } = LEVELS[world.level];
    const { enemies, formation } = waves[world.wave];
    const types = enemies.flatMap(({ type, count }) => Array(count).fill(type));
    const places = types.map((_, i) => FORMATIONS[formation](i, types.length));
    const entering = ENTRY_Y - Math.min(...places.map(([, y]) => y));
    types.forEach((type, i) => {
      const [x, y] = places[i];
      const enemy = createEnemy(type, world.level, x, y);
      enemy.entering = entering;
      enemy.age = random() * 6;
      enemy.dir = x < WIDTH / 2 ? 1 : -1;
      world.enemies.push(enemy);
    });
    world.wave += 1;
  }

  function endLevel() {
    if (world.level === LAST_LEVEL) {
      world.won = true;
      world.over = true;
      return;
    }
    reward(world);
    world.level += 1;
    world.wave = 0;
    world.pause = LEVEL_PAUSE;
    fireIn = LEVELS[world.level].fireIntervalSeconds;
    world.shots.length = 0;
    world.enemyShots.length = 0;
    world.arcs.length = 0;
    world.blasts.length = 0;
    world.beam = null;
  }

  /** Waves follow one another as the field is cleared. */
  function advance(dt) {
    if (world.enemies.length > 0) return;
    if (world.pause > 0) {
      world.pause = Math.max(0, world.pause - dt);
    } else if (world.wave < LEVELS[world.level].waves.length) {
      spawnWave();
    } else {
      endLevel();
    }
    if (world.wave > 0 && world.pause === 0 && world.enemies.length === 0 && world.wave < LEVELS[world.level].waves.length) {
      world.pause = WAVE_PAUSE;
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
    const near = input.aim ? null : closest(world.enemies, ship);
    const target = input.aim ?? (near && leadOf(world.weapon, ship, near));
    ship.angle = target ? Math.atan2(target.y - ship.y, target.x - ship.x) : -Math.PI / 2;
    if (input.fire && ship.reload === 0 && familyOf(world.weapon) !== 'stream') {
      ship.reload = 1 / world.weapon.shotsPerSecond / (world.power.rapid ? 2 : 1);
      fire(world);
    }
  }

  const isBoss = (enemy) => enemy.type in PATROLS;

  /** How fast time goes for an enemy or a shot, under the slow and freeze power-ups. */
  function pace(boss = false) {
    if (world.power.freeze) return boss ? 0.5 : 0;
    return world.power.slow ? 0.5 : 1;
  }

  function moveEnemy(enemy, time) {
    const dt = time * pace(isBoss(enemy));
    const { x, y } = enemy;
    enemy.age += dt;
    // The flash of a hit ends even on a frozen enemy.
    enemy.flash = Math.max(0, enemy.flash - time);
    const speed = ENEMY_SPEED * ENEMIES[enemy.type].speed * LEVELS[world.level].speedMultiplier;
    const patrol = PATROLS[enemy.type];
    const edge = enemy.w / 2 + 10;
    if (enemy.entering > 0) {
      const way = Math.min(enemy.entering, ENTRY_SPEED * dt);
      enemy.entering -= way;
      enemy.y += way;
    } else if (patrol) {
      enemy.y = Math.min(patrol.y, enemy.y + 90 * dt);
      enemy.x += enemy.dir * speed * (1 + enemy.phase * 0.5) * dt;
    } else {
      const { sway, chase, from = 0 } = MOVES[enemy.type] ?? {};
      enemy.y += speed * dt;
      if (enemy.type === 'escape') enemy.x += enemy.dir * speed * dt;
      if (sway) enemy.x += Math.sin(enemy.age * sway[1]) * sway[0] * dt;
      if (chase && enemy.y > from) enemy.x += clamp(ship.x - enemy.x, -chase, chase) * dt;
      // One that gets past comes back from the top: a wave ends when all are gone.
      if (enemy.y > HEIGHT + 30) enemy.y = -30;
    }
    if (enemy.x < edge) enemy.dir = 1;
    if (enemy.x > WIDTH - edge) enemy.dir = -1;
    enemy.x = clamp(enemy.x, enemy.w / 2, WIDTH - enemy.w / 2);
    // How it is moving, for the needle to aim ahead; a return from the top is not a move.
    enemy.vx = time > 0 ? (enemy.x - x) / time : 0;
    enemy.vy = time > 0 && enemy.y >= y ? (enemy.y - y) / time : 0;
  }

  /** One enemy of the wave fires at a time, however many there are. */
  function fireEnemies(dt) {
    fireIn -= dt * (world.power.slow ? 0.5 : 1);
    if (fireIn > 0) return;
    const ready = world.enemies.filter((enemy) => enemy.y > 0 && enemy.y < HEIGHT * 0.7 && pace(isBoss(enemy)) > 0);
    if (ready.length === 0) return;
    fireIn = LEVELS[world.level].fireIntervalSeconds;
    const enemy = ready[Math.floor(random() * ready.length)];
    const count = enemy.type === 'boss_root' ? 3 + enemy.phase * 2 : enemy.type === 'syntax_error' ? 3 : 1;
    const aim = Math.atan2(ship.y - enemy.y, ship.x - enemy.x);
    for (let i = 0; i < count && world.enemyShots.length < MAX_ENEMY_SHOTS; i += 1) {
      const angle = aim + (i - (count - 1) / 2) * 0.24;
      world.enemyShots.push({
        x: enemy.x,
        y: enemy.y,
        vx: Math.cos(angle) * ENEMY_SHOT_SPEED,
        vy: Math.sin(angle) * ENEMY_SHOT_SPEED,
        look: `enemy_shot_${SHOT_LOOKS[enemy.type] ?? 'zero'}`,
      });
    }
  }

  /** `sure`: it lands whatever the enemy shows, as the bomb does. */
  function damage(enemy, amount, { sure = false } = {}) {
    const { alternateSprite, phases } = ENEMIES[enemy.type];
    if (!(enemy.age - enemy.flashed < FLASH_GAP)) {
      enemy.flash = 0.08;
      enemy.flashed = enemy.age;
    }
    // It flips with every hit and only the flipped side can be hurt.
    if (alternateSprite && !sure) {
      enemy.flipped = !enemy.flipped;
      if (enemy.flipped) return;
    }
    enemy.hp -= amount;
    if (enemy.hp <= 0) {
      world.score += pointsFor(enemy.type, world.level) * (world.power.double ? 2 : 1);
      leave(world, enemy, random);
      world.hits.push({ x: enemy.x, y: enemy.y, type: enemy.type, size: enemy.scale });
      return;
    }
    if (!phases) return;
    let phase = 0;
    let share = phases[0].hpShare;
    while (phase < phases.length - 1 && 1 - enemy.hp / enemy.maxHp >= share - 1e-9) share += phases[++phase].hpShare;
    if (phase === enemy.phase) return;
    enemy.phase = phase;
    [enemy.w, enemy.h] = BOSS_HITS[phase].map((size) => size * enemy.scale);
    world.hits.push({ x: enemy.x, y: enemy.y, type: enemy.type });
  }

  /** Whether a box of half sides `rx` × `ry` around a point is on the enemy. */
  const touches = (enemy, { x, y }, rx, ry = rx) =>
    Math.abs(x - enemy.x) < enemy.w / 2 + rx && Math.abs(y - enemy.y) < enemy.h / 2 + ry;

  /** Arcs and explosions only last a moment. */
  function fade(list, dt) {
    prune(list, (effect) => (effect.life -= dt) > 0);
  }

  function shipHit() {
    world.hits.push({ x: ship.x, y: ship.y, type: 'ship' });
    world.enemyShots.length = 0;
    ship.safe = hurt(world, SAFE_TIME);
  }

  const onField = ({ x, y }) => x > -20 && x < WIDTH + 20 && y > -20 && y < HEIGHT + 20;

  /** @param {number} dt @param {Input} input */
  function step(dt, input) {
    if (world.over) return;
    moveShip(dt, input);
    fade(world.arcs, dt);
    fade(world.blasts, dt);
    wear(world, dt);
    for (const shot of world.enemyShots) {
      shot.x += shot.vx * dt * pace();
      shot.y += shot.vy * dt * pace();
    }
    for (const enemy of world.enemies) moveEnemy(enemy, dt);
    fly(world, dt, isBoss);

    prune(world.shots, (shot) => onField(shot) && strike(world, shot, { touches, damage }));
    beam(world, input.fire, { damage, reach: HEIGHT });
    carry(world, dt, { isBoss, damage });
    prune(world.enemies, (enemy) => enemy.hp > 0);
    prune(world.enemyShots, onField);

    if (ship.safe === 0) {
      const near = (shot) => (shot.x - ship.x) ** 2 + (shot.y - ship.y) ** 2 < (SHIP_RADIUS + 2) ** 2;
      if (world.enemyShots.some(near) || world.enemies.some((enemy) => touches(enemy, ship, SHIP_RADIUS * 0.7))) shipHit();
    }
    if (world.over) return;

    fireEnemies(dt);
    advance(dt);
  }

  return world;
}
