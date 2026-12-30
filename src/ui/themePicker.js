import { t } from '../i18n.js';
import { button, el } from './dom.js';
import {
  canCreateTheme, createTheme, currentMode, currentTheme, deleteTheme, isCustomTheme, listThemes, onThemeChange, setMode, setTheme, updateTheme,
} from './theme.js';
import { CORNERS, MAX_NAME, OPACITY } from './themes.js';
import { createSegmented } from './toolStrip.js';

/**
 * The themes in Settings: day or night, a card for each theme, and the editor
 * of the user's own. A change shows at once in the whole app and is saved as it
 * is made, so closing the dialog in the middle loses nothing.
 * @param {HTMLElement} container
 * @param {(message: string, kind?: string) => void} [notify]
 * @returns {() => void} stops following the theme; for when the dialog closes
 */
export function createThemePicker(container, notify) {
  let editing = false;
  const root = el('section', 'theme-picker');
  root.setAttribute('aria-label', t('Theme'));
  container.append(root);

  function saved(ok) {
    if (!ok) notify?.(t('This setting could not be saved and will reset on restart.'), 'error');
  }

  const modeSwitch = createSegmented(
    t('Day or night'),
    [
      { value: 'light', label: t('Day') },
      { value: 'dark', label: t('Night') },
    ],
    (mode) => saved(setMode(mode))
  );

  function head(title) {
    const node = el('div', 'theme-picker__head');
    node.append(el('div', 'settings-row__label', title), modeSwitch.element);
    return node;
  }

  function card(theme) {
    const look = theme[currentMode()];
    const node = button('', 'theme-card', () => saved(setTheme(theme.id)));
    node.dataset.theme = theme.id;
    node.setAttribute('aria-pressed', String(theme.id === currentTheme().id));
    const sample = el('span', 'theme-card__sample');
    sample.setAttribute('aria-hidden', 'true');
    sample.style.background = look.bg;
    for (const name of ['text', 'accent', 'string', 'number', 'keyword']) {
      const line = el('span', 'theme-card__line');
      line.style.background = look[name];
      sample.append(line);
    }
    node.append(sample, el('span', 'theme-card__name', theme.name));
    return node;
  }

  function drawGallery() {
    // Drawn again on every pick: focus stays on the same card.
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.theme : undefined;
    const cards = el('div', 'theme-picker__cards');
    cards.append(...listThemes().map(card));
    const actions = el('div', 'theme-picker__actions');
    const create = button(t('Create a theme from this one'), 'vault-btn', () => {
      editing = true;
      saved(createTheme(t('My theme')));
      const name = root.querySelector('.theme-editor__name');
      name?.focus();
      name?.select();
    });
    create.disabled = !canCreateTheme();
    actions.append(create);
    if (isCustomTheme(currentTheme().id)) {
      actions.append(button(t('Edit {0}', currentTheme().name), 'vault-btn', () => {
        editing = true;
        draw();
        root.querySelector('.theme-editor__name')?.focus();
      }));
    }
    root.replaceChildren(head(t('Theme')), cards, actions);
    if (focused) root.querySelector(`[data-theme="${focused}"]`)?.focus();
  }

  function field(label, input) {
    const node = el('label', 'theme-editor__field');
    node.append(el('span', undefined, label), input);
    return node;
  }

  function slider(label, name, { min, max, usual }, unit) {
    const theme = currentTheme();
    const input = el('input');
    Object.assign(input, { type: 'range', min, max, step: 1 });
    input.value = theme[name] ?? usual;
    const shown = el('output', undefined, `${input.value}${unit}`);
    input.addEventListener('input', () => {
      shown.textContent = `${input.value}${unit}`;
      saved(updateTheme(theme.id, { [name]: Number(input.value) }));
    });
    const node = field(label, input);
    node.append(shown);
    return node;
  }

  function sampleCode() {
    const node = el('pre', 'theme-editor__code');
    node.setAttribute('aria-hidden', 'true');
    const part = (kind, value) => {
      const span = el('span', undefined, value);
      span.style.color = `var(--code-${kind})`;
      node.append(span);
    };
    for (const [kind, value] of [
      ['punctuation', '{ '], ['key', '"app"'], ['punctuation', ': '], ['string', '"Doc Scout"'], ['punctuation', ', '],
      ['key', '"port"'], ['punctuation', ': '], ['number', '8080'], ['punctuation', ', '],
      ['key', '"ready"'], ['punctuation', ': '], ['keyword', 'true'], ['punctuation', ' }'],
    ]) part(kind, value);
    return node;
  }

  function drawEditor() {
    const theme = currentTheme();
    const name = el('input', 'theme-editor__name');
    Object.assign(name, { type: 'text', maxLength: MAX_NAME, value: theme.name });
    name.addEventListener('input', () => saved(updateTheme(theme.id, { name: name.value })));

    const colors = el('div', 'theme-editor__grid');
    for (const [key, label] of [
      ['bg', t('Background')], ['text', t('Text')], ['accent', t('Accent')], ['key', t('Keys')],
      ['string', t('Texts in quotes')], ['number', t('Numbers')], ['keyword', 'true / false / null'],
    ]) {
      const input = el('input');
      Object.assign(input, { type: 'color', value: theme[currentMode()][key] });
      input.dataset.color = key;
      input.addEventListener('input', () => saved(updateTheme(theme.id, { look: { [key]: input.value } })));
      colors.append(field(label, input));
    }

    const shape = el('div', 'theme-editor__grid');
    shape.append(slider(t('Opacity of menus and windows'), 'opacity', OPACITY, '%'), slider(t('Round corners'), 'corners', CORNERS, ' px'));

    const done = button(t('Done'), 'primary', () => {
      editing = false;
      draw();
      root.querySelector(`[data-theme="${theme.id}"]`)?.focus();
    });
    let sure = false;
    const remove = button(t('Delete theme'), 'vault-btn', () => {
      if (!sure) {
        sure = true;
        remove.textContent = t('Click again to delete it');
        return;
      }
      editing = false;
      saved(deleteTheme(theme.id));
      root.querySelector('[aria-pressed="true"].theme-card')?.focus();
    });
    const actions = el('div', 'theme-picker__actions');
    actions.append(done, remove);
    root.replaceChildren(
      head(t('Your theme')),
      field(t('Name'), name),
      colors,
      shape,
      sampleCode(),
      el('p', 'settings-row__desc', t('Day and night have their own colors. A text that would be hard to read is adjusted. Changes are saved as you make them.')),
      actions
    );
  }

  let shownMode = null;
  let shownId = null;
  function draw() {
    const mode = currentMode();
    const { id } = currentTheme();
    modeSwitch.set(mode);
    if (editing && isCustomTheme(id)) {
      // Not on its own changes: that would close the colour being picked.
      if (shownMode !== mode || shownId !== id) drawEditor();
      [shownMode, shownId] = [mode, id];
    } else {
      editing = false;
      [shownMode, shownId] = [null, null];
      drawGallery();
    }
  }

  draw();
  return onThemeChange(draw);
}
