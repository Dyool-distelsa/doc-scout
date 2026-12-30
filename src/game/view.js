import { MARK_FOLD, MARK_NEEDLE, MARK_PAGE } from '../ui/brandMark.js';
import { text } from './texts.js';
import { BOSS_EVERY, HEIGHT, KINDS, WIDTH } from './world.js';

/**
 * Draws a world on a canvas. Text, glow and shapes are drawn once into small
 * images when the game opens; a frame only copies them, so it stays cheap.
 */

const FONT = "'Cascadia Code', Consolas, monospace";
const LOOK = {
  brace: { text: '{', size: 38, color: '#8f98f0' },
  comma: { text: ',,', size: 40, color: '#e2b340' },
  null: { text: 'null', size: 24, color: '#4cb782' },
  error: { text: 'ERROR', size: 25, color: '#eb5757' },
  boss: { color: '#c08bf5' },
  ship: { color: '#ff5a45' },
};
const BOSS_LINES = ['{"id":7,"ok":true,"tags":["a","b"],"n":', '[1,2,3,{"x":null,"y":[]}],"next":{"id":', '8,"name":"minified","deep":{"er":[{}]}}}'];
const MAX_SPARKS = 140;
const STARS = 60;

/** @param {HTMLCanvasElement} canvas @param {{ calm?: boolean }} [options] `calm`: no sparks and still stars. */
export function createView(canvas, { calm = false } = {}) {
  // Opaque: the browser does not have to blend it with the app behind.
  const context = canvas.getContext('2d', { alpha: false });
  const sparks = [];
  const stars = Array.from({ length: STARS }, () => ({
    x: Math.random() * WIDTH,
    y: Math.random() * HEIGHT,
    depth: 0.3 + Math.random() * 0.7,
  }));
  let scale = 1;
  let images = {};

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

  function word({ text: letters, size, color }, w, h) {
    return image(w + 32, h + 32, (target) => {
      target.font = `700 ${size}px ${FONT}`;
      target.fillStyle = color;
      target.shadowColor = color;
      target.shadowBlur = 12 * scale;
      // A comma sits below the line: lift it to the middle of its box.
      target.fillText(letters, 0, letters === ',,' ? -size * 0.28 : 0);
    });
  }

  function bossBlock(w, h, white) {
    return image(w + 32, h + 32, (target) => {
      target.shadowColor = LOOK.boss.color;
      target.shadowBlur = 16 * scale;
      target.fillStyle = white ? '#ffffff' : '#241b33';
      target.beginPath();
      target.rect(-w / 2, -h / 2, w, h);
      target.fill();
      target.shadowBlur = 0;
      target.clip();
      target.strokeStyle = LOOK.boss.color;
      target.lineWidth = 3;
      target.strokeRect(-w / 2, -h / 2, w, h);
      target.font = `600 14px ${FONT}`;
      target.fillStyle = LOOK.boss.color;
      BOSS_LINES.forEach((line, row) => target.fillText(line, 0, (row - 1) * 20));
    });
  }

  const disc = (radius, color) =>
    image(radius * 2 + 16, radius * 2 + 16, (target) => {
      target.shadowColor = color;
      target.shadowBlur = 8 * scale;
      target.fillStyle = color;
      target.beginPath();
      target.arc(0, 0, radius, 0, Math.PI * 2);
      target.fill();
    });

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
      shot: disc(4, '#8fd3ff'),
      enemyShot: disc(5, '#ff4d4d'),
      boss: [340, 240, 150].map((w) => bossBlock(w, KINDS.boss.h, false)),
      bossFlash: [340, 240, 150].map((w) => bossBlock(w, KINDS.boss.h, true)),
    };
    for (const kind of ['brace', 'comma', 'null', 'error']) {
      const { w, h } = KINDS[kind];
      images[kind] = word(LOOK[kind], w, h);
      images[`${kind}Flash`] = word({ ...LOOK[kind], color: '#ffffff' }, w, h);
    }
  }

  const put = ({ node, w, h }, x, y) => context.drawImage(node, x - w / 2, y - h / 2, w, h);

  function burst({ x, y, kind }) {
    const count = kind === 'boss' || kind === 'ship' ? 40 : 12;
    for (let i = 0; i < count && sparks.length < MAX_SPARKS; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 220;
      sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.3 + Math.random() * 0.4, color: LOOK[kind].color });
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

  function drawEnemy(enemy) {
    const picked = images[enemy.flash > 0 && !calm ? `${enemy.kind}Flash` : enemy.kind];
    put(enemy.kind === 'boss' ? picked[enemy.broken] : picked, enemy.x, enemy.y);
    if (enemy.kind !== 'boss') return;
    context.fillStyle = '#3a2c52';
    context.fillRect(WIDTH / 2 - 150, 14, 300, 6);
    context.fillStyle = LOOK.boss.color;
    context.fillRect(WIDTH / 2 - 150, 14, (300 * enemy.hp) / enemy.maxHp, 6);
  }

  function drawBanner(world) {
    context.globalAlpha = Math.min(1, world.pause * 2);
    context.fillStyle = '#e6e7ea';
    context.font = `700 34px ${FONT}`;
    context.textAlign = 'center';
    context.fillText(world.wave % BOSS_EVERY === 0 ? text('boss') : `${text('wave')} ${world.wave}`, WIDTH / 2, HEIGHT * 0.36);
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
      context.fillStyle = '#0c0d12';
      context.fillRect(0, 0, WIDTH, HEIGHT);
      context.fillStyle = '#4b5068';
      for (const star of stars) {
        if (!calm) star.y = (star.y + star.depth * 45 * dt) % HEIGHT;
        context.fillRect(star.x, star.y, star.depth * 2.4, star.depth * 2.4);
      }
      if (!calm) world.hits.forEach(burst);
      world.hits.length = 0;
      for (const shot of world.shots) put(images.shot, shot.x, shot.y);
      for (const enemy of world.enemies) drawEnemy(enemy);
      for (const shot of world.enemyShots) put(images.enemyShot, shot.x, shot.y);
      if (!world.over) drawShip(world.ship);
      drawSparks(dt);
      // A still picture (before the game, or resized in pause) has its own title over it.
      if (world.pause > 0 && dt > 0) drawBanner(world);
    },
  };
}
