import { MARK_FOLD, MARK_NEEDLE, MARK_PAGE } from '../ui/brandMark.js';
import bossesAtlas from './assets/bosses.json';
import bossesUrl from './assets/bosses.png';
import enemiesAtlas from './assets/enemies.json';
import enemiesUrl from './assets/enemies.png';
import fxAtlas from './assets/fx.json';
import fxUrl from './assets/fx.png';
import itemsAtlas from './assets/items.json';
import itemsUrl from './assets/items.png';
import { BLINK_TIME, spriteOf } from './items.js';
import { LEVELS, spriteName, WEAPONS } from './levels.js';
import { text } from './texts.js';
import { BLAST_TIME } from './weapons.js';
import { HEIGHT, WIDTH } from './world.js';

/**
 * Draws a world on a canvas. Enemies and shots are copied from the atlases, and
 * the ship is drawn once into small images when the game opens, so a frame
 * stays cheap.
 */

const FONT = "'Cascadia Code', Consolas, monospace";
/** Color of the sparks of what breaks. */
const COLORS = {
  object: '#8f98f0',
  array: '#4cc3ff',
  string: '#5ee687',
  number: '#ffc65c',
  true: '#2fe0c5',
  null: '#c4cad8',
  comma: '#d98bf5',
  colon: '#d4f25c',
  escape: '#ff9a45',
  trailing_comma: '#ff6b3d',
  syntax_error: '#ff4d5e',
  boss_root: '#a970ff',
  ship: '#ff5a45',
};
const MAX_SPARKS = 140;
const STARS = 60;

/** @param {HTMLCanvasElement} canvas @param {{ calm?: boolean }} [options] `calm`: no sparks and still stars. */
export function createView(canvas, { calm = false } = {}) {
  // Opaque: the browser does not have to blend it with the app behind.
  const context = canvas.getContext('2d', { alpha: false });
  const sparks = [];
  const booms = [];
  const stars = Array.from({ length: STARS }, () => ({
    x: Math.random() * WIDTH,
    y: Math.random() * HEIGHT,
    depth: 0.3 + Math.random() * 0.7,
  }));
  let scale = 1;
  let images = {};
  const [enemies, bosses, fx, items] = [[enemiesAtlas, enemiesUrl], [bossesAtlas, bossesUrl], [fxAtlas, fxUrl], [itemsAtlas, itemsUrl]].map(([atlas, url]) => {
    const node = new Image();
    node.src = url;
    return { node, frames: atlas.frames, perPixel: Number(atlas.meta.scale) };
  });

  /** An image of `w` × `h` world units, painted by `paint` around its centre. */
  function image(w, h, paint) {
    const node = document.createElement('canvas');
    node.width = Math.ceil(w * scale);
    node.height = Math.ceil(h * scale);
    const target = node.getContext('2d');
    target.scale(scale, scale);
    target.translate(w / 2, h / 2);
    target.textAlign = 'center';
    target.textBaseline = 'middle';
    paint(target);
    return { node, w, h };
  }

  /** The mark, centred on its needle, at `size` times its own scale. */
  function mark(target, shapes, size) {
    target.scale(size, size);
    target.translate(-65, -65);
    for (const [path, color] of shapes) {
      target.fillStyle = color;
      target.fill(new Path2D(path));
    }
  }

  function buildImages() {
    images = {
      // The D lies on its back: the round side is the nose.
      ship: image(76, 76, (target) => {
        target.rotate(-Math.PI / 2);
        mark(target, [MARK_PAGE, MARK_FOLD], 0.55);
      }),
      needle: image(80, 80, (target) => {
        target.rotate(Math.PI / 2);
        mark(target, MARK_NEEDLE, 1.05);
      }),
    };
  }

  const put = ({ node, w, h }, x, y) => context.drawImage(node, x - w / 2, y - h / 2, w, h);

  /** A frame of an atlas, centred, at `size` world units per pixel of the art. */
  function sprite({ node, frames, perPixel }, name, x, y, size) {
    const { frame } = frames[name];
    const w = (frame.w / perPixel) * size;
    const h = (frame.h / perPixel) * size;
    context.drawImage(node, frame.x, frame.y, frame.w, frame.h, x - w / 2, y - h / 2, w, h);
  }

  /** A shot of the ship points where it is going; the art points up. */
  function drawShot({ x, y, vx, vy, look, size = 2 }) {
    context.translate(x, y);
    context.rotate(Math.atan2(vy, vx) + Math.PI / 2);
    sprite(fx, look, 0, 0, size);
    context.setTransform(scale, 0, 0, scale, 0, 0);
  }

  /** The stream: its sprite repeated from the ship to where it stops. */
  function drawBeam({ x, y, angle, length, look }) {
    context.translate(x, y);
    context.rotate(angle + Math.PI / 2);
    for (let along = 36; along < length; along += 20) sprite(fx, look, 0, -along, 1.5);
    context.setTransform(scale, 0, 0, scale, 0, 0);
  }

  function drawEffects({ arcs, blasts }) {
    context.strokeStyle = '#cfe4ff';
    context.lineWidth = 3;
    for (const { x1, y1, x2, y2 } of arcs) {
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo((x1 + x2) / 2 + (calm ? 0 : Math.random() * 24 - 12), (y1 + y2) / 2);
      context.lineTo(x2, y2);
      context.stroke();
    }
    for (const { x, y, life } of blasts) sprite(fx, `explosion_${Math.min(4, Math.floor((1 - life / BLAST_TIME) * 5))}`, x, y, 8);
  }

  /** The explosion of what was destroyed, at the size it had. */
  function drawBooms(dt) {
    let kept = 0;
    for (const boom of booms) {
      boom.life -= dt;
      if (boom.life <= 0) continue;
      booms[kept++] = boom;
      sprite(fx, `explosion_${Math.min(4, Math.floor((1 - boom.life / BLAST_TIME) * 5))}`, boom.x, boom.y, boom.size);
    }
    booms.length = kept;
  }

  function drawItems(list) {
    const beat = calm ? 0 : Math.floor(performance.now() / 250) % 2;
    for (const { id, x, y, life } of list) {
      // Blinks when it is about to go.
      if (life < BLINK_TIME && Math.floor(life * 8) % 2) continue;
      sprite(items, `${spriteOf(id)}_${beat}`, x, y, 1.7);
    }
  }

  /** The shield around the ship and the drone beside it. */
  function drawAid({ ship, shield, drone }) {
    if (shield > 0) {
      context.strokeStyle = '#4cc3ff';
      context.lineWidth = shield;
      context.beginPath();
      context.arc(ship.x, ship.y, 34, 0, Math.PI * 2);
      context.stroke();
    }
    if (drone) sprite(items, 'power_drone_0', drone.x, drone.y, 1.2);
  }

  /** Hearts and fragments, the saved rollback and the time left of each power-up. */
  function drawStatus({ lives, slots, fragments, rollback, power }) {
    for (let i = 0; i < slots; i += 1) sprite(items, i < lives ? 'hud_heart_full' : 'hud_heart_empty', 20 + i * 26, HEIGHT - 20, 1.3);
    let x = 20 + slots * 26;
    if (fragments > 0) sprite(items, `hud_fragment_${fragments}`, x, HEIGHT - 20, 1.3);
    if (rollback) sprite(items, 'life_rollback_0', x + 30, HEIGHT - 20, 1.3);
    x = WIDTH - 24;
    for (const [id, left] of Object.entries(power)) {
      sprite(items, `${spriteOf(id)}_0`, x, HEIGHT - 28, 1.5);
      context.fillStyle = '#e6e7ea';
      context.font = `600 12px ${FONT}`;
      context.textAlign = 'center';
      context.fillText(String(Math.ceil(left)), x, HEIGHT - 4);
      x -= 36;
    }
  }

  /** Says what was just taken: the icons alone do not. */
  function drawNotice({ notice }) {
    if (!notice) return;
    const weapon = notice.id.startsWith('weapon_') && WEAPONS.get(notice.id.slice('weapon_'.length));
    const label = weapon ? text('weapon', `${weapon.name}${weapon.mk > 1 ? ' II' : ''}`) : text(notice.id);
    context.globalAlpha = Math.min(1, notice.life * 2);
    context.fillStyle = '#e6e7ea';
    context.font = `700 18px ${FONT}`;
    context.textAlign = 'center';
    context.fillText(label, WIDTH / 2, 48);
    context.globalAlpha = 1;
  }

  function burst({ x, y, type, size }) {
    if (size) booms.push({ x, y, size: size * 1.4, life: BLAST_TIME });
    const count = type === 'boss_root' || type === 'syntax_error' || type === 'ship' ? 40 : 12;
    for (let i = 0; i < count && sparks.length < MAX_SPARKS; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 220;
      sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.3 + Math.random() * 0.4, color: COLORS[type] });
    }
  }

  function drawSparks(dt) {
    let kept = 0;
    for (const spark of sparks) {
      spark.life -= dt;
      if (spark.life <= 0) continue;
      sparks[kept++] = spark;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      context.globalAlpha = Math.min(1, spark.life * 3);
      context.fillStyle = spark.color;
      context.fillRect(spark.x - 2, spark.y - 2, 4, 4);
    }
    sparks.length = kept;
    context.globalAlpha = 1;
  }

  function drawShip({ x, y, angle, safe }) {
    // Blinks while nothing can hit it.
    if (safe > 0) context.globalAlpha = calm || Math.floor(safe * 8) % 2 ? 0.45 : 1;
    const flame = calm ? 14 : 10 + Math.random() * 10;
    context.fillStyle = '#ffb347';
    context.beginPath();
    context.moveTo(x - 9, y + 20);
    context.lineTo(x + 9, y + 20);
    context.lineTo(x, y + 20 + flame);
    context.fill();
    put(images.ship, x, y);
    context.translate(x, y);
    context.rotate(angle);
    put(images.needle, 0, 0);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.globalAlpha = 1;
  }

  function drawEnemy(enemy, level) {
    const frame = enemy.flash > 0 && !calm ? 'hit' : calm ? 0 : Math.floor(enemy.age * 4) % 2;
    const atlas = enemy.type === 'boss_root' ? bosses : enemies;
    sprite(atlas, `${spriteName(enemy, level)}_${frame}`, enemy.x, enemy.y, enemy.scale);
    if (enemy.type !== 'boss_root' && enemy.type !== 'syntax_error') return;
    context.fillStyle = '#3a2c52';
    context.fillRect(WIDTH / 2 - 150, 14, 300, 6);
    context.fillStyle = COLORS[enemy.type];
    context.fillRect(WIDTH / 2 - 150, 14, (300 * enemy.hp) / enemy.maxHp, 6);
  }

  function drawBanner({ level, pause }) {
    const { kind } = LEVELS[level];
    context.globalAlpha = Math.min(1, pause * 2);
    context.fillStyle = '#e6e7ea';
    context.font = `700 34px ${FONT}`;
    context.textAlign = 'center';
    context.fillText(`${text('level')} ${level}`, WIDTH / 2, HEIGHT * 0.36);
    if (kind !== 'normal') context.fillText(text(kind), WIDTH / 2, HEIGHT * 0.36 + 44);
    context.globalAlpha = 1;
  }

  return {
    /** Match the pixels of the canvas to its size on screen, at most twice the world's. */
    resize() {
      const wanted = Math.min(2, Math.max(1, (canvas.clientWidth * (window.devicePixelRatio || 1)) / WIDTH));
      if (wanted === scale && images.ship) return;
      scale = wanted;
      canvas.width = Math.round(WIDTH * scale);
      canvas.height = Math.round(HEIGHT * scale);
      buildImages();
    },
    draw(world, dt) {
      context.setTransform(scale, 0, 0, scale, 0, 0);
      // Pixel art: enlarged without blurring.
      context.imageSmoothingEnabled = false;
      context.fillStyle = '#0c0d12';
      context.fillRect(0, 0, WIDTH, HEIGHT);
      context.fillStyle = '#4b5068';
      for (const star of stars) {
        if (!calm) star.y = (star.y + star.depth * 45 * dt) % HEIGHT;
        context.fillRect(star.x, star.y, star.depth * 2.4, star.depth * 2.4);
      }
      if (!calm) world.hits.forEach(burst);
      world.hits.length = 0;
      if (world.beam) drawBeam(world.beam);
      for (const shot of world.shots) drawShot(shot);
      for (const enemy of world.enemies) drawEnemy(enemy, world.level);
      drawEffects(world);
      drawBooms(dt);
      drawStatus(world);
      drawNotice(world);
      for (const shot of world.enemyShots) sprite(fx, shot.look, shot.x, shot.y, 2.5);
      drawItems(world.items);
      if (!world.over) {
        drawShip(world.ship);
        drawAid(world);
      }
      drawSparks(dt);
      // A still picture (before the game, or resized in pause) has its own title over it.
      if (world.wave === 0 && world.pause > 0 && dt > 0) drawBanner(world);
    },
  };
}
