import { LEVELS } from '../ai/levels';
import type { TimeControl } from '../game/clock';
import type { Color } from '../game/game';
import type { MatchConfig } from '../game/storage';
import { choice, el, openDialog } from './dialog';

const MODES: MatchConfig['mode'][] = ['ai', 'human', 'online'];

const TIMES: [string, TimeControl | null][] = [
  ['Sin reloj', null],
  ['3 min + 2 s', { base: 180, increment: 2 }],
  ['5 min', { base: 300, increment: 0 }],
  ['10 min + 5 s', { base: 600, increment: 5 }],
  ['15 min + 10 s', { base: 900, increment: 10 }],
];

export function askNewGame(current: MatchConfig): Promise<MatchConfig | null> {
  return openDialog<MatchConfig>({ className: 'new-game', label: 'Nueva partida' }, (close) => {
    const mode = choice(
      'mode',
      'Rival',
      ['Contra la IA', 'Dos jugadores', 'Online'],
      MODES.indexOf(current.mode),
    );
    const color = choice(
      'color',
      'Tu color',
      ['Blancas', 'Al azar', 'Negras'],
      current.humanColor === 'w' ? 0 : 2,
    );
    const level = choice('level', 'Nivel', LEVELS.map((l) => l.name), current.level);
    const time = choice(
      'time',
      'Reloj',
      TIMES.map(([name]) => name),
      Math.max(0, TIMES.findIndex(([, t]) => t?.base === current.time?.base)),
    );
    const rotate = el('input', { type: 'checkbox', checked: current.autoRotate });
    const rotateRow = el('label', { className: 'check' }, rotate, 'Girar el tablero en cada turno');

    const update = () => {
      const selected = MODES[mode.value()];
      color.fieldset.hidden = selected === 'human';
      level.fieldset.hidden = selected !== 'ai';
      rotateRow.hidden = selected !== 'human';
    };
    mode.fieldset.addEventListener('change', update);
    update();

    const colors: Color[] = ['w', Math.random() < 0.5 ? 'w' : 'b', 'b'];
    const start = () =>
      close({
        mode: MODES[mode.value()],
        humanColor: colors[color.value()],
        level: level.value(),
        time: TIMES[time.value()][1],
        autoRotate: rotate.checked,
      });
    return [
      el('h2', {}, 'Nueva partida'),
      mode.fieldset,
      color.fieldset,
      level.fieldset,
      time.fieldset,
      rotateRow,
      el(
        'div',
        { className: 'dialog-buttons' },
        el('button', { className: 'primary', onclick: start }, 'Empezar'),
      ),
    ];
  });
}
