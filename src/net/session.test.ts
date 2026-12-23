import { beforeEach, describe, expect, it } from 'vitest';
import { Game, parseLan } from '../game/game';
import type { Link, LinkEvents, LinkFactory } from './link';
import { merge, type Message, parseMessage, type State } from './protocol';
import { roomHash, parseHash } from './records';
import { guestRecord, hostRecord, type OnlineRecord, OnlineSession, type Table } from './session';

/** Red en memoria: entrega los mensajes en orden al llamar a `flush`. */
class Network {
  host: LinkEvents | null = null;
  private queue: (() => void)[] = [];
  private guests = new Map<object, LinkEvents>();
  private active: object | null = null;

  link: LinkFactory = (role, _room, events): Link => {
    const id = {};
    const post = (run: () => void) => this.queue.push(run);
    if (role === 'host') {
      this.host = events;
      const toGuest = (to: object, m: Message) =>
        post(() => this.guests.get(to)?.message(structuredClone(m), 'host'));
      return {
        send: (m) => this.active && toGuest(this.active, m),
        accept: (from) => void (this.active = from as object),
        reject: (from, m) => toGuest(from as object, m),
        close: () => {},
      };
    }
    this.guests.set(id, events);
    post(() => events.open());
    return {
      send: (m) => post(() => this.host?.message(structuredClone(m), id)),
      accept: () => {},
      reject: () => {},
      close: () => void this.guests.delete(id),
    };
  };

  flush(): void {
    for (let run = this.queue.shift(); run; run = this.queue.shift()) run();
  }

  /** Se pierde todo lo que estaba en camino. */
  cut(): void {
    this.queue = [];
    this.host?.down();
    for (const guest of this.guests.values()) guest.down();
  }

  reconnect(): void {
    for (const guest of this.guests.values()) guest.open();
    this.flush();
  }
}

class Player implements Table {
  game = new Game();
  toasts: { text: string; action?: { run(): void } }[] = [];
  session: OnlineSession;

  constructor(readonly record: OnlineRecord, network: Network) {
    this.session = new OnlineSession(record, this, network.link);
  }
  state = (): State => ({
    moves: this.game.history.map((m) => m.lan),
    declared: this.game.declaredOutcome,
    clock: null,
  });
  load(record: OnlineRecord): boolean {
    const game = Game.fromMoves(record.state.moves, record.state.declared);
    if (game) this.game = game;
    return game !== null;
  }
  move = (move: string): boolean => this.game.play(parseLan(move)) !== null;
  concede(reason: 'resign' | 'flag'): boolean {
    if (this.game.outcome) return false;
    const rival = this.session.record.color === 'w' ? 'b' : 'w';
    this.game[reason](rival);
    return true;
  }
  takeBack(color: 'w' | 'b'): boolean {
    const count = this.game.turn === color ? 2 : 1;
    if (this.game.history.length < count) return false;
    for (let i = 0; i < count; i++) this.game.undo();
    return true;
  }
  agreeDraw = (): void => this.game.agreeDraw();
  isOver = (): boolean => this.game.outcome !== null;
  refresh = (): void => {};
  notify = (text: string, action?: { run(): void }): void => void this.toasts.push({ text, action });

  play(move: string): void {
    expect(this.move(move)).toBe(true);
    this.session.sendMove(move, null);
  }
  resign(): void {
    this.game.resign(this.session.record.color);
    this.session.sendEnd('resign');
  }
}

let network: Network;
let host: Player;
let guest: Player;
const same = () => {
  expect(guest.state()).toEqual(host.state());
  return host.state();
};

beforeEach(() => {
  network = new Network();
  host = new Player(hostRecord('w', null), network);
  expect(host.session.waiting).toBe(true);
  guest = new Player(guestRecord(host.record.room), network);
  network.flush();
});

describe('sesión online', () => {
  it('conecta, reparte colores e intercambia jugadas', () => {
    expect([host.session.connected, guest.session.connected]).toEqual([true, true]);
    expect(guest.record.color).toBe('b');
    host.play('e2e4');
    network.flush();
    guest.play('e7e5');
    network.flush();
    expect(same().moves).toEqual(['e2e4', 'e7e5']);
  });

  it('rechaza a una tercera persona sin afectar a la partida', () => {
    const intruder = new Player(guestRecord(host.record.room), network);
    network.flush();
    expect(intruder.session.ended).toMatch(/dos jugadores/);
    host.play('d2d4');
    network.flush();
    expect(same().moves).toEqual(['d2d4']);
  });

  it('recupera la última jugada perdida, sea de quien sea', () => {
    host.play('e2e4');
    network.cut();
    expect(host.session.connected).toBe(false);
    network.reconnect();
    expect(same().moves).toEqual(['e2e4']);
    guest.play('e7e5');
    network.cut();
    network.reconnect();
    expect(same().moves).toEqual(['e2e4', 'e7e5']);
  });

  it('recupera un abandono perdido', () => {
    host.play('e2e4');
    network.flush();
    guest.resign();
    network.cut();
    network.reconnect();
    expect(same().declared).toEqual({ winner: 'w', reason: 'resign' });
  });

  it('ignora jugadas ilegales y vuelve a poner de acuerdo los tableros', () => {
    host.play('e2e4');
    network.flush();
    guest.session.sendMove('e7e4', null);
    network.flush();
    expect(same().moves).toEqual(['e2e4']);
  });

  it('acuerda tablas en ambos sentidos', () => {
    guest.session.draw();
    network.flush();
    host.toasts.at(-1)!.action!.run();
    network.flush();
    expect(same().declared).toEqual({ winner: null, reason: 'agreement' });
  });

  it('acepta tablas ofrecidas por el anfitrión', () => {
    host.session.draw();
    network.flush();
    guest.session.draw();
    network.flush();
    expect(same().declared?.reason).toBe('agreement');
  });

  it('una oferta caduca cuando el rival mueve', () => {
    guest.session.draw();
    network.flush();
    host.play('e2e4');
    host.toasts.at(-1)!.action?.run();
    network.flush();
    expect(same().declared).toBeNull();
  });

  it('deshace una jugada solo si el rival lo permite', () => {
    host.play('e2e4');
    network.flush();
    host.session.requestUndo();
    network.flush();
    expect(same().moves).toEqual(['e2e4']);
    guest.toasts.at(-1)!.action!.run();
    network.flush();
    expect(same().moves).toEqual([]);

    host.play('d2d4');
    network.flush();
    guest.play('d7d5');
    network.flush();
    host.play('c2c4');
    network.flush();
    guest.session.requestUndo();
    network.flush();
    host.toasts.at(-1)!.action!.run();
    network.flush();
    expect(same().moves).toEqual(['d2d4']);
  });

  it('mover anula la petición de deshacer', () => {
    host.play('e2e4');
    network.flush();
    host.session.requestUndo();
    network.flush();
    guest.play('e7e5');
    guest.toasts.at(-1)!.action!.run();
    network.flush();
    expect(same().moves).toEqual(['e2e4', 'e7e5']);
  });

  it('dos finales simultáneos acaban igual en los dos lados', () => {
    host.resign();
    guest.resign();
    network.flush();
    expect(same().declared).toEqual({ winner: 'b', reason: 'resign' });
  });

  it('la revancha cambia los colores', () => {
    guest.resign();
    network.flush();
    guest.session.requestRematch();
    network.flush();
    host.session.requestRematch();
    network.flush();
    expect(same().moves).toEqual([]);
    expect([host.record.color, guest.record.color, guest.record.round]).toEqual(['b', 'w', 1]);
    guest.play('e2e4');
    network.flush();
    expect(same().moves).toEqual(['e2e4']);
  });

  it('avisa si el rival se marcha', () => {
    guest.session.leave(true);
    network.flush();
    expect(host.game.outcome).toEqual({ winner: 'w', reason: 'resign' });
    expect(host.session.ended).toMatch(/ha salido/);
  });
});

describe('mensajes', () => {
  it('descarta datos mal formados', () => {
    const state = { moves: ['e2e4'], declared: null, clock: null };
    expect(parseMessage({ t: 'hello', token: 'a', round: 0, state })).not.toBeNull();
    for (const bad of [
      null,
      'hola',
      { t: 'otro' },
      { t: 'move', round: 0, ply: 1, move: '<img>', left: null },
      { t: 'move', round: 0, ply: 1, move: 'e2e4', left: -5 },
      { t: 'hello', token: 'a', round: 0, state: { ...state, moves: 'e2e4' } },
      { t: 'sync', round: 0, color: 'x', time: null, state },
      { t: 'sync', round: 0, color: 'w', time: { base: 0, increment: 0 }, state },
    ]) {
      expect(parseMessage(bad)).toBeNull();
    }
  });

  it('el invitado no puede adjudicarse la victoria al reconectar', () => {
    const state: State = { moves: ['e2e4'], declared: null, clock: { w: 1000, b: 1000 } };
    const claim: State = {
      ...state,
      declared: { winner: 'b', reason: 'resign' },
      clock: { w: 1, b: 900 },
    };
    expect(merge(state, claim, 'b')).toEqual({ ...state, clock: { w: 1000, b: 900 } });
  });

  it('interpreta los enlaces', () => {
    expect(parseHash(roomHash('abcdefghijk2', 'host'))).toEqual({ room: 'abcdefghijk2', host: true });
    expect(parseHash(roomHash('abcdefghijk2', 'guest'))).toEqual({ room: 'abcdefghijk2', host: false });
    expect(parseHash('#sala=corta')).toBeNull();
  });
});
