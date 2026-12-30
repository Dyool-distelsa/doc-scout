import { language } from '../i18n.js';

/** The texts of the game. They live here, not in i18n.es.js, so the app never loads them. */
export const TEXTS = {
  en: {
    start: 'Defend your documents',
    how: 'Move with WASD or the arrows, aim with the mouse and hold click or Space to fire. Without the mouse, the needle aims by itself.',
    play: 'Play',
    paused: 'Paused',
    resume: 'Resume',
    over: 'Game over',
    again: 'Play again',
    record: 'New record!',
    result: '{0} points, wave {1}',
    score: 'Points',
    best: 'Record',
    wave: 'Wave',
    boss: 'Minified JSON!',
    lives: 'Lives',
    keys: 'P or Esc pauses · Esc again leaves',
    close: 'Close',
  },
  es: {
    start: 'Defiende tus documentos',
    how: 'Muévete con WASD o las flechas, apunta con el mouse y mantén clic o Espacio para disparar. Sin el mouse, la aguja apunta sola.',
    play: 'Jugar',
    paused: 'En pausa',
    resume: 'Seguir',
    over: 'Fin del juego',
    again: 'Jugar otra vez',
    record: '¡Nuevo récord!',
    result: '{0} puntos, oleada {1}',
    score: 'Puntos',
    best: 'Récord',
    wave: 'Oleada',
    boss: '¡JSON minificado!',
    lives: 'Vidas',
    keys: 'P o Esc pausa · Esc otra vez sale',
    close: 'Cerrar',
  },
};

/** @param {keyof typeof TEXTS.en} key @param {...*} args */
export const text = (key, ...args) => TEXTS[language][key].replace(/\{(\d)\}/g, (_, index) => String(args[index]));
