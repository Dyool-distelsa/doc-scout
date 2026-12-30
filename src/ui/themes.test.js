import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast, isHexColor, LOOK_COLORS, luminance, mix, readable, themeTokens } from './themeColors.js';
import { MAX_CUSTOM, parseCustomThemes, THEMES } from './themes.js';

const SURFACES = ['--color-bg', '--color-bg-alt', '--color-bg-elevated'];
const looks = THEMES.flatMap((theme) => ['dark', 'light'].map((mode) => [`${theme.id} ${mode}`, theme[mode], mode]));

describe('built-in themes', () => {
  it('are Scout and five more, each with a day and a night', () => {
    expect(THEMES).toHaveLength(6);
    expect(new Set(THEMES.map(({ id }) => id)).size).toBe(6);
    for (const [name, look, mode] of looks) {
      expect(LOOK_COLORS.every((color) => isHexColor(look[color])), name).toBe(true);
      expect(luminance(look.bg) < 0.2, name).toBe(mode === 'dark');
    }
  });

  it('has the other nights softer than Scout', () => {
    for (const theme of THEMES.slice(1)) expect(luminance(theme.dark.bg), theme.id).toBeGreaterThan(luminance(THEMES[0].dark.bg) * 2);
  });

  it('shows Scout with the colours main.css really uses', () => {
    const css = readFileSync(new URL('../styles/main.css', import.meta.url), 'utf8').replace(/\r/g, '');
    const block = (selector) => css.slice(css.indexOf(`\n${selector} {`)).split('\n}')[0];
    for (const [mode, selector] of [['dark', ':root'], ['light', ":root[data-theme='light']"]]) {
      for (const [color, token] of [['bg', 'color-bg'], ['text', 'color-text'], ['accent', 'color-accent'], ['key', 'code-key'], ['string', 'code-string'], ['number', 'code-number'], ['keyword', 'code-keyword']]) {
        expect(block(selector), `${mode} ${color}`).toContain(`--${token}: ${THEMES[0][mode][color]};`);
      }
    }
  });
});

describe('themeTokens', () => {
  const odd = { bg: '#777777', text: '#777777', accent: '#7a7a7a', key: '#777777', string: '#808080', number: '#707070', keyword: '#777777' };
  const cases = [...looks.map(([name, look]) => [name, look]), ['grey on grey', odd], ['all white', Object.fromEntries(LOOK_COLORS.map((c) => [c, '#ffffff']))], ['all black', Object.fromEntries(LOOK_COLORS.map((c) => [c, '#000000']))]];

  it.each(cases)('keeps every text readable: %s', (_, look) => {
    const tokens = themeTokens(look);
    for (const surface of SURFACES) {
      for (const name of ['--color-text', '--color-text-dim', '--color-accent-text', '--color-error', '--color-warning', '--color-success', '--code-key', '--code-string', '--code-number', '--code-keyword']) {
        expect(contrast(tokens[name], tokens[surface]), `${name} on ${surface}`).toBeGreaterThanOrEqual(4.4);
      }
    }
    expect(contrast(tokens['--color-on-accent'], tokens['--color-accent'])).toBeGreaterThan(3.9);
    expect(contrast(tokens['--color-on-error'], tokens['--color-error'])).toBeGreaterThan(3.9);
  });

  it('leaves alone a colour that already reads', () => {
    expect(readable('#ffffff', '#000000')).toBe('#ffffff');
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  });

  it('writes opacity and corners only when the theme has them', () => {
    const plain = themeTokens(THEMES[1].dark);
    expect(Object.keys(plain).filter((name) => /opacity|filter|radius/.test(name))).toEqual([]);
    expect(themeTokens(THEMES[1].dark, { opacity: 80, corners: 12 })).toMatchObject({ '--menu-opacity': '80%', '--dialog-opacity': '80%', '--radius-lg': '12px', '--radius-sm': '6px' });
    expect(themeTokens(THEMES[1].dark, { opacity: 100 })['--dialog-filter']).toBe('none');
  });
});

describe('parseCustomThemes', () => {
  const mine = { id: 'custom-a', name: 'Mine', dark: THEMES[1].dark, light: THEMES[1].light, opacity: 90, corners: 4 };

  it('gives back what was stored', () => {
    expect(parseCustomThemes(JSON.stringify([mine]))).toEqual([mine]);
  });

  it('is empty for damaged text', () => {
    for (const raw of [null, undefined, '', '{', '{}', '3', '[null,1,"x",{}]']) expect(parseCustomThemes(raw), String(raw)).toEqual([]);
  });

  it('lets nothing but colours and numbers through', () => {
    const [theme] = parseCustomThemes(JSON.stringify([{ id: 'custom-b', name: '  ', dark: { bg: 'red;}*{display:none', text: '#abcdef' }, opacity: 3, corners: 'x' }]));
    expect(theme.name).toBe('My theme');
    expect(theme.dark).toEqual({ ...THEMES[0].dark, text: '#abcdef' });
    expect(theme.light).toEqual(THEMES[0].light);
    expect([theme.opacity, theme.corners]).toEqual([70, undefined]);
  });

  it('drops repeated or foreign ids, and what is over the limit', () => {
    expect(parseCustomThemes(JSON.stringify([mine, mine, { ...mine, id: 'ocean' }, { ...mine, id: 'custom-"]' }]))).toHaveLength(1);
    expect(parseCustomThemes(JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ ...mine, id: `custom-${i}` }))))).toHaveLength(MAX_CUSTOM);
  });
});
