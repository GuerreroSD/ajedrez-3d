import { formatTime } from '../game/clock';
import { type Color, type Game, type Move, opposite, type PieceSymbol } from '../game/game';
import { el } from './dialog';
import { GLYPHS, spanishSan } from './messages';

export interface Action {
  id: string;
  icon: string;
  label: string;
  run(): void;
}

const VALUE_ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

/** Panel lateral: jugadores, relojes, capturas, historial y botones. */
export class Panel {
  private history = document.querySelector<HTMLOListElement>('#history')!;
  private slots = [
    document.querySelector<HTMLElement>('#player-top')!,
    document.querySelector<HTMLElement>('#player-bottom')!,
  ];
  private clocks: Partial<Record<Color, HTMLElement>> = {};
  private buttons = new Map<string, HTMLButtonElement>();

  constructor(actions: Action[]) {
    const nav = document.querySelector<HTMLElement>('#actions')!;
    for (const { id, icon, label, run } of actions) {
      const glyph = el('span', { className: 'icon' }, icon);
      glyph.setAttribute('aria-hidden', 'true');
      const button = el('button', { onclick: run }, glyph, el('span', {}, label));
      button.dataset.action = id;
      this.buttons.set(id, button);
      nav.append(button);
    }
  }

  setEnabled(id: string, enabled: boolean): void {
    this.buttons.get(id)!.disabled = !enabled;
  }

  setVisible(id: string, visible: boolean): void {
    this.buttons.get(id)!.hidden = !visible;
  }

  setLabel(id: string, label: string): void {
    this.buttons.get(id)!.lastElementChild!.textContent = label;
  }

  update(
    game: Game,
    view: {
      side: Color;
      names: Record<Color, string>;
      thinking: boolean;
      time: Record<Color, number> | null;
    },
  ): void {
    const captured = game.captured();
    const balance = game.materialBalance();
    [opposite(view.side), view.side].forEach((color, i) => {
      const slot = this.slots[i];
      const active = !game.outcome && game.turn === color;
      slot.className = `player player-${color}${active ? ' active' : ''}`;
      const advantage = color === 'w' ? balance : -balance;
      const pieces = [...captured[color]]
        .sort((a, b) => VALUE_ORDER.indexOf(a) - VALUE_ORDER.indexOf(b))
        .map((type) => GLYPHS[type])
        .join('');
      const clock = el('time', { hidden: !view.time });
      this.clocks[color] = clock;
      slot.replaceChildren(
        el('span', { className: 'dot' }),
        el(
          'div',
          { className: 'who' },
          el('strong', {}, view.names[color]),
          el('small', {}, active && view.thinking ? 'Pensando…' : ''),
        ),
        clock,
        el(
          'div',
          { className: 'captured' },
          el('span', { className: `taken-${opposite(color)}` }, pieces),
          advantage > 0 ? ` +${advantage}` : '',
        ),
      );
    });
    if (view.time) this.updateClocks(view.time);
    this.renderHistory(game.history);
  }

  updateClocks(time: Record<Color, number>): void {
    for (const color of ['w', 'b'] as const) {
      const clock = this.clocks[color];
      if (!clock) continue;
      const text = formatTime(time[color]);
      if (clock.textContent !== text) clock.textContent = text;
      clock.classList.toggle('low', time[color] < 20_000);
    }
  }

  private renderHistory(moves: Move[]): void {
    const rows: HTMLElement[] = [];
    for (let i = 0; i < moves.length; i += 2) {
      const pair = moves.slice(i, i + 2);
      rows.push(
        el(
          'li',
          {},
          el('span', { className: 'number' }, `${i / 2 + 1}.`),
          ...pair.map((move, j) =>
            el(
              'span',
              { className: i + j === moves.length - 1 ? 'move latest' : 'move' },
              spanishSan(move.san),
            ),
          ),
        ),
      );
    }
    this.history.replaceChildren(...rows);
    this.history.scrollTo(this.history.scrollWidth, this.history.scrollHeight);
  }
}
