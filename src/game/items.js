/**
 * What falls and what it does: weapon modules, lives and power-ups. Chances,
 * weights, durations and limits come from the configuration.
 */
import { LEVELS, LIVES, POWERUPS, WEAPONS } from './levels.js';
import { closest } from './weapons.js';

const FALL_SPEED = 90;
/** How fast what is guaranteed, or drawn by the magnet, flies to the ship. */
const HOMING_SPEED = 480;
/** Seconds a falling item waits to be taken; it blinks during the last ones. */
export const ITEM_TIME = 8;
export const BLINK_TIME = 2;
const REACH = 40;
/** Seconds the name of what was taken stays on screen. */
const NOTICE_TIME = 1.8;
const REVIVE_LIVES = 2;
const REVIVE_SAFE = 3;
const SHIELD_HITS = 3;
const BOMB_BOSS_SHARE = 0.2;
const DRONE_SHARE = 0.4;
const DRONE_RATE = 4;
const DRONE_SHOT_SPEED = 700;

/** The pickup of the atlas an item shows. */
export function spriteOf(id) {
  if (id.startsWith('weapon_')) return id;
  return POWERUPS.find((power) => power.id === id)?.sprite ?? id;
}

/** Life slots already earned by the levels before `level`, for a game that starts there. */
export const slotsAt = (level) =>
  Math.min(
    LIVES.maxSlots,
    LIVES.startSlots + LEVELS.slice(0, level).filter((one) => one.guaranteedDrops.includes('life_container')).length
  );

function place(world, id, x, y, { homing = false } = {}) {
  world.items.push({ id, x, y, homing, life: ITEM_TIME });
}

/** What an enemy that was just destroyed leaves behind. */
export function leave(world, { x, y }, random) {
  const level = LEVELS[world.level];
  if (random() < LIVES.fragmentDropChance) place(world, 'life_fragment', x, y);
  if (random() >= level.powerupDropChance) return;
  const unlocked = POWERUPS.filter((power) => power.unlockLevel <= world.level);
  let pick = random() * unlocked.reduce((sum, { dropWeight }) => sum + dropWeight, 0);
  const power = unlocked.find(({ dropWeight }) => (pick -= dropWeight) < 0);
  if (power) place(world, power.id, x, y);
}

/**
 * What the level gives when it ends. It flies to the ship, so it is never
 * lost. A ship down to one life for some levels without getting any gets one.
 */
export function reward(world) {
  const drops = [...LEVELS[world.level].guaranteedDrops];
  const gotLife = world.gotLife || drops.some((id) => id.startsWith('life_'));
  world.dryLevels = gotLife ? 0 : world.dryLevels + 1;
  world.gotLife = false;
  const { whenLives, levelsWithoutLifeDrop, grants } = LIVES.pity;
  if (world.lives <= whenLives && world.dryLevels >= levelsWithoutLifeDrop) {
    drops.push(grants);
    world.dryLevels = 0;
  }
  drops.forEach((id, i) => place(world, id, world.width / 2 + (i - (drops.length - 1) / 2) * 70, 70, { homing: true }));
}

function addHeart(world) {
  if (world.lives < world.slots) world.lives += 1;
  else world.score += LIVES.fullLivesConversion.life_heart;
}

function takeLife(world, id) {
  world.gotLife = true;
  if (id === 'life_heart') addHeart(world);
  if (id === 'life_container') {
    world.slots = Math.min(LIVES.maxSlots, world.slots + 1);
    world.lives = world.slots;
  }
  if (id === 'life_rollback') world.rollback = true;
  if (id !== 'life_fragment') return;
  if (world.lives >= world.slots) {
    world.score += LIVES.fullLivesConversion.life_fragment;
    return;
  }
  world.fragments += 1;
  if (world.fragments < LIVES.fragmentsPerLife) return;
  world.fragments = 0;
  addHeart(world);
}

/** The bomb takes the common enemies and their shots, and a bite of the bosses. */
function bomb(world, { isBoss, damage }) {
  world.enemyShots.length = 0;
  for (const enemy of world.enemies) {
    if (enemy.hp > 0) damage(enemy, isBoss(enemy) ? enemy.maxHp * BOMB_BOSS_SHARE : enemy.hp, { sure: true });
  }
}

export function take(world, id, helpers) {
  world.notice = { id, life: NOTICE_TIME };
  if (id.startsWith('weapon_')) {
    world.weapon = WEAPONS.get(id.slice('weapon_'.length));
    return;
  }
  if (id.startsWith('life_')) {
    takeLife(world, id);
    return;
  }
  if (id === 'bomb') {
    bomb(world, helpers);
    return;
  }
  // Taking one again starts its time over; it does not add up.
  world.power[id] = POWERUPS.find((power) => power.id === id).durationSeconds;
  if (id === 'shield') world.shield = SHIELD_HITS;
}

/** Losing a life, unless the shield takes the hit. @returns seconds of safety */
export function hurt(world, safe) {
  if (world.shield > 0) {
    world.shield -= 1;
    if (world.shield === 0) delete world.power.shield;
    return safe / 2;
  }
  world.lives -= 1;
  if (world.lives > 0) return safe;
  if (world.rollback) {
    world.rollback = false;
    world.lives = REVIVE_LIVES;
    return REVIVE_SAFE;
  }
  world.over = true;
  return safe;
}

/** Items fall, or fly to the ship, and are taken on touching it. */
export function carry(world, dt, helpers) {
  const { ship } = world;
  const taken = [];
  let kept = 0;
  for (const item of world.items) {
    const dx = ship.x - item.x;
    const dy = ship.y - item.y;
    const far = Math.hypot(dx, dy);
    if (item.homing || world.power.magnet) {
      const way = Math.min(far, HOMING_SPEED * dt);
      if (far > 0) {
        item.x += (dx / far) * way;
        item.y += (dy / far) * way;
      }
    } else {
      item.y = Math.min(world.height - 30, item.y + FALL_SPEED * dt);
      item.life -= dt;
    }
    if (Math.hypot(ship.x - item.x, ship.y - item.y) < REACH) taken.push(item.id);
    else if (item.life > 0) world.items[kept++] = item;
  }
  world.items.length = kept;
  for (const id of taken) take(world, id, helpers);
}

/** Time runs out for the power-ups, and the drone fires while it lasts. */
export function wear(world, dt) {
  if (world.notice && (world.notice.life -= dt) <= 0) world.notice = null;
  for (const id of Object.keys(world.power)) {
    world.power[id] -= dt;
    if (world.power[id] > 0) continue;
    delete world.power[id];
    if (id === 'shield') world.shield = 0;
  }
  if (!world.power.drone) {
    world.drone = null;
    return;
  }
  world.drone ??= { reload: 0 };
  const { drone, ship, weapon } = world;
  drone.x = Math.max(20, Math.min(world.width - 20, ship.x + 46));
  drone.y = ship.y + 6;
  drone.reload -= dt;
  const target = closest(world.enemies, drone, (enemy) => enemy.y > 0);
  if (drone.reload > 0 || !target) return;
  drone.reload = 1 / DRONE_RATE;
  const angle = Math.atan2(target.y - drone.y, target.x - drone.x);
  world.shots.push({
    x: drone.x,
    y: drone.y,
    vx: Math.cos(angle) * DRONE_SHOT_SPEED,
    vy: Math.sin(angle) * DRONE_SHOT_SPEED,
    damage: (weapon.effectiveDps * DRONE_SHARE) / DRONE_RATE,
    look: 'player_parse_mk1',
  });
}
