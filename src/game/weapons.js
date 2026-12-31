/**
 * How each family of weapon behaves. Damage, rate and number of projectiles
 * come from the configuration; what a shot does on its way and when it hits is
 * decided here.
 */

const SHOT_SPEED = 760;
/** Radians a missile can turn in a second. */
const TURN_RATE = 7;
const CHAIN_JUMPS = 3;
const CHAIN_REACH = 220;
const BLAST_RADIUS = 100;
const PULL_REACH = 170;
const PULL_SPEED = 140;
const BEAM_HALF_WIDTH = 6;
/** Seconds an arc of the chain and an explosion stay on screen. */
export const ARC_TIME = 0.12;
export const BLAST_TIME = 0.3;

/**
 * `hx`, `hy`: half of the hitbox. `size`: world units per pixel of the art.
 * `pierce`: enemies it goes through before it is spent. `fan`: radians between
 * two projectiles.
 */
const FAMILIES = {
  parse: {},
  split: { fan: 0, gap: 16 },
  spread: {},
  regex: { pierce: Infinity },
  arrow: { fan: 0.5, speed: 520 },
  stream: {},
  catch: { pierce: 1, hx: 28, hy: 12, size: 4, speed: 560 },
  fork: {},
  minify: { size: 2.5, hx: 10, hy: 10, speed: 520 },
  gc: { pierce: Infinity, size: 3, hx: 22, hy: 22, speed: 260 },
};

export const familyOf = ({ id }) => id.split('_')[0];

/**
 * Where to point to hit a moving enemy: where it will be when the shot gets
 * there. The stream is instant, so it points straight at it.
 */
export function leadOf(weapon, from, { x, y, vx = 0, vy = 0 }) {
  const family = familyOf(weapon);
  if (family === 'stream') return { x, y };
  const { speed = SHOT_SPEED } = FAMILIES[family];
  let time = 0;
  for (let i = 0; i < 3; i += 1) time = distance(from, { x: x + vx * time, y: y + vy * time }) / speed;
  return { x: x + vx * time, y: y + vy * time };
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** The closest living enemy to `point` among those `accept` takes. */
export function closest(enemies, point, accept = () => true) {
  let best = null;
  let bestDistance = Infinity;
  for (const enemy of enemies) {
    if (enemy.hp <= 0 || !accept(enemy)) continue;
    const far = distance(enemy, point);
    if (far < bestDistance) [best, bestDistance] = [enemy, far];
  }
  return best;
}

/** Fire one volley of the weapon of the world from its ship. */
export function fire(world) {
  const { ship, weapon } = world;
  const family = familyOf(weapon);
  const { fan = 0.16, gap = 0, pierce = 0, hx = 4, hy = 4, size = 2, speed = SHOT_SPEED } = FAMILIES[family];
  for (let i = 0; i < weapon.projectiles; i += 1) {
    const side = i - (weapon.projectiles - 1) / 2;
    const angle = ship.angle + side * fan;
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    world.shots.push({
      x: ship.x + x * 30 - y * side * gap,
      y: ship.y + y * 30 + x * side * gap,
      vx: x * speed,
      vy: y * speed,
      damage: weapon.damage,
      look: weapon.projectile,
      family,
      hx,
      hy,
      size,
      pierce,
      /** Enemies already hit: a shot that goes through hurts each one once. */
      struck: new Set(),
    });
  }
}

/** A missile turns towards the closest enemy it can still hit. */
function steer(world, shot, dt) {
  const target = closest(world.enemies, shot);
  if (!target) return;
  const heading = Math.atan2(shot.vy, shot.vx);
  const wanted = Math.atan2(target.y - shot.y, target.x - shot.x);
  const off = Math.atan2(Math.sin(wanted - heading), Math.cos(wanted - heading));
  const turn = heading + Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, off));
  const speed = Math.hypot(shot.vx, shot.vy);
  shot.vx = Math.cos(turn) * speed;
  shot.vy = Math.sin(turn) * speed;
}

/**
 * The black hole drags what is near, sideways and up only: never down on the
 * ship that fired it. Bosses are too heavy.
 */
function pull(world, shot, dt, heavy) {
  for (const enemy of world.enemies) {
    const far = distance(enemy, shot);
    if (heavy(enemy) || far === 0 || far > PULL_REACH) continue;
    const step = Math.min(far, PULL_SPEED * dt);
    enemy.x += ((shot.x - enemy.x) / far) * step;
    enemy.y += Math.min(0, (shot.y - enemy.y) / far) * step;
  }
}

/** Move the shots of the ship, with what they do on the way. */
export function fly(world, dt, heavy) {
  for (const shot of world.shots) {
    if (shot.family === 'arrow') steer(world, shot, dt);
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    if (shot.family === 'gc') pull(world, shot, dt, heavy);
  }
}

/** Lightning jumps from the enemy it hit to others close by. */
function chain(world, shot, first, damage) {
  const done = new Set([first]);
  let from = first;
  for (let jump = 0; jump < CHAIN_JUMPS; jump += 1) {
    const next = closest(world.enemies, from, (enemy) => !done.has(enemy) && distance(enemy, from) <= CHAIN_REACH);
    if (!next) return;
    world.arcs.push({ x1: from.x, y1: from.y, x2: next.x, y2: next.y, life: ARC_TIME });
    damage(next, shot.damage);
    done.add(next);
    from = next;
  }
}

/** Plasma hurts everything around where it bursts. */
function blast(world, shot, first, damage) {
  world.blasts.push({ x: shot.x, y: shot.y, life: BLAST_TIME });
  for (const enemy of world.enemies) {
    if (enemy !== first && enemy.hp > 0 && distance(enemy, shot) <= BLAST_RADIUS + enemy.w / 2) damage(enemy, shot.damage);
  }
}

/**
 * Apply a shot to what it touches.
 * @returns {boolean} whether the shot goes on
 */
export function strike(world, shot, { touches, damage }) {
  if (shot.family === 'catch') {
    const { x, y, hx, hy } = shot;
    world.enemyShots = world.enemyShots.filter((other) => Math.abs(other.x - x) > hx || Math.abs(other.y - y) > hy);
  }
  for (const enemy of world.enemies) {
    if (enemy.hp <= 0 || shot.struck?.has(enemy) || !touches(enemy, shot, shot.hx ?? 4, shot.hy ?? 4)) continue;
    damage(enemy, shot.damage);
    if (shot.family === 'fork') chain(world, shot, enemy, damage);
    if (shot.family === 'minify') blast(world, shot, enemy, damage);
    shot.struck?.add(enemy);
    if (!(shot.pierce > 0)) return false;
    shot.pierce -= 1;
  }
  return true;
}

/**
 * The stream is not made of shots: it is a ray from the ship that stops at the
 * first enemy in its way, and hurts it at the rate of the weapon.
 */
export function beam(world, firing, { damage, reach }) {
  const { ship, weapon } = world;
  if (!firing || familyOf(weapon) !== 'stream') {
    world.beam = null;
    return;
  }
  const x = Math.cos(ship.angle);
  const y = Math.sin(ship.angle);
  let length = reach;
  let target = null;
  for (const enemy of world.enemies) {
    const along = (enemy.x - ship.x) * x + (enemy.y - ship.y) * y;
    const aside = Math.abs((enemy.x - ship.x) * y - (enemy.y - ship.y) * x);
    if (enemy.hp <= 0 || along <= 0 || aside > (enemy.w + enemy.h) / 4 + BEAM_HALF_WIDTH) continue;
    const front = Math.max(0, along - enemy.h / 2);
    if (front < length) [length, target] = [front, enemy];
  }
  world.beam = { x: ship.x, y: ship.y, angle: ship.angle, length, look: weapon.projectile };
  if (ship.reload > 0) return;
  ship.reload = 1 / weapon.shotsPerSecond / (world.power.rapid ? 2 : 1);
  if (target) damage(target, weapon.damage);
}
