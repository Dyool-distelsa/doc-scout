/**
 * What `assets/game_config.json` says about levels, enemies and weapons. The
 * game takes the number of levels from it, so adding levels is adding entries.
 */
import CONFIG from './assets/game_config.json';

export const LEVELS = CONFIG.levels;
export const ENEMIES = CONFIG.enemies;
export const LIVES = CONFIG.lives;
export const POWERUPS = CONFIG.powerups;
export const LAST_LEVEL = LEVELS.length - 1;

export const WEAPONS = new Map(CONFIG.weapons.map((weapon) => [weapon.id, weapon]));

/** The weapon the ship carries when it reaches `level`. */
export const weaponFor = (level) => WEAPONS.get(LEVELS[level].expectedWeapon);

/** Where a lost game starts again: the first level of the ten it reached. */
export const restartLevel = (level) => level - (level % 10);

export const hpFor = (type, level) => Math.ceil(ENEMIES[type].baseHp * LEVELS[level].hpMultiplier);
export const pointsFor = (type, level) => ENEMIES[type].points * LEVELS[level].scoreMultiplier;

/** The atlas animation of an enemy as it looks now: `object_t3`, `boss_root_2_t4`. */
export function spriteName({ type, flipped, phase }, level) {
  const { alternateSprite, phases } = ENEMIES[type];
  const base = phases?.[phase].sprite ?? (flipped ? alternateSprite : type);
  return `${base}${LEVELS[level].spriteSuffix}`;
}
