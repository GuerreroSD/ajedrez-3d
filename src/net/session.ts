import type { TimeControl } from '../game/clock';
import { type Color, opposite } from '../game/game';
import type { Link, LinkFactory, Role } from './link';
import { merge, type Message, parseMessage, randomCode, type State } from './protocol';

/** Todo lo necesario para retomar la partida tras recargar o perder la conexión. */
export interface OnlineRecord {
  version: 1;
  role: Role;
  room: string;
  /** Identifica al invitado. El anfitrión guarda el del primero que entra. */
  token: string | null;
  round: number;
  /** Color de quien juega en este navegador. */
  color: Color;
  time: TimeControl | null;
  state: State;
  updated: number;
}

/** Lo que la sesión necesita del tablero. */
export interface Table {
  state(): State;
  /** Sustituye la partida entera. */
  load(record: OnlineRecord): boolean;
  /** Juega la jugada del rival; false si no es posible. */
  move(move: string, left: number | null): boolean;
  /** El rival abandona o agota su tiempo; false si la partida ya había terminado. */
  concede(reason: 'resign' | 'flag'): boolean;
  agreeDraw(): void;
  /** Retira la última jugada de `color` y la respuesta, si la hay. */
  takeBack(color: Color): boolean;
  isOver(): boolean;
  /** Ha cambiado la conexión o alguna oferta. */
  refresh(): void;
  notify(text: string, action?: { label: string; run(): void }): void;
}

const EMPTY: State = { moves: [], declared: null, clock: null };

export function hostRecord(color: Color, time: TimeControl | null): OnlineRecord {
  return {
    version: 1,
    role: 'host',
    room: randomCode(12),
    token: null,
    round: 0,
    color,
    time,
    state: EMPTY,
    updated: 0,
  };
}

export function guestRecord(room: string): OnlineRecord {
  return { ...hostRecord('b', null), role: 'guest', room, token: randomCode(24) };
}

/** Mantiene dos tableros de acuerdo. En caso de duda decide el del anfitrión. */
export class OnlineSession {
  connected = false;
  /** Motivo por el que la sesión ha terminado sin remedio. */
  ended: string | null = null;
  private link: Link;
  private offered: Role | null = null;
  /** Quién ha pedido deshacer su última jugada. Cualquier jugada anula la petición. */
  private undoAsked: Role | null = null;
  private rematch = { mine: false, rival: false };

  constructor(
    readonly record: OnlineRecord,
    private table: Table,
    createLink: LinkFactory,
  ) {
    this.link = createLink(record.role, record.room, {
      open: () => this.greet(),
      message: (data, from) => {
        const message = parseMessage(data);
        if (message && !this.ended) this.receive(message, from);
      },
      down: () => {
        this.connected = false;
        this.offered = this.undoAsked = null;
        this.table.refresh();
      },
    });
  }

  /** Aún no ha entrado nadie con el enlace. */
  get waiting(): boolean {
    return this.record.role === 'host' && this.record.token === null;
  }

  get status(): string | null {
    if (this.ended) return this.ended;
    if (this.connected) return null;
    if (this.waiting) return 'Esperando a tu rival…';
    return this.record.role === 'guest' && this.record.updated === 0
      ? 'Conectando con tu rival…'
      : 'Sin conexión con tu rival. Reintentando…';
  }

  get rematchRequested(): boolean {
    return this.rematch.mine;
  }

  sendMove(move: string, left: number | null): void {
    // Al mover se rechaza la oferta de tablas del rival; la propia sigue en pie.
    if (this.offered && this.offered !== this.record.role) this.offered = null;
    this.undoAsked = null;
    this.link.send({ ...this.stamp(), t: 'move', move, left });
  }

  sendEnd(reason: 'resign' | 'flag'): void {
    this.link.send({ ...this.stamp(), t: reason });
  }

  /** Ofrece tablas, o las acepta si ya las ha ofrecido el rival. */
  draw(): void {
    if (!this.connected || this.table.isOver()) return;
    if (this.offered && this.offered !== this.record.role) {
      this.acceptDraw();
    } else if (!this.offered) {
      this.offered = this.record.role;
      this.link.send({ ...this.stamp(), t: 'offer' });
      this.table.notify('Has ofrecido tablas.');
    }
  }

  /** Pide permiso para retirar la última jugada propia. */
  requestUndo(): void {
    if (!this.connected || this.table.isOver() || this.undoAsked === this.record.role) return;
    this.undoAsked = this.record.role;
    this.link.send({ ...this.stamp(), t: 'undo' });
    this.table.notify('Has pedido deshacer tu jugada.');
  }

  requestRematch(): void {
    if (!this.table.isOver() || this.ended) return;
    this.rematch.mine = true;
    this.link.send({ ...this.stamp(), t: 'rematch' });
    this.startRematch();
    if (this.rematch.mine && !this.rematch.rival) this.table.notify('Has pedido la revancha.');
    this.table.refresh();
  }

  /** Se marcha para siempre. */
  leave(resign: boolean): void {
    if (this.ended) return;
    if (resign) this.sendEnd('resign');
    this.link.send({ t: 'bye' });
    this.finish('Has salido de la partida');
  }

  /** Corta la conexión sin despedirse: se podrá retomar. */
  suspend(): void {
    this.link.close();
  }

  private finish(reason: string): void {
    this.ended = reason;
    this.connected = false;
    const { link } = this;
    setTimeout(() => link.close(), 500); // Da tiempo a que salga el último mensaje.
  }

  private stamp(): { round: number; ply: number } {
    return { round: this.record.round, ply: this.table.state().moves.length };
  }

  private greet(): void {
    this.link.send({
      t: 'hello',
      token: this.record.token!,
      round: this.record.round,
      state: this.table.state(),
    });
  }

  private sync(): void {
    const { round, color, time } = this.record;
    this.link.send({ t: 'sync', round, color: opposite(color), time, state: this.table.state() });
  }

  /** Los tableros no coinciden: se impone el del anfitrión. */
  private repair(): void {
    if (this.record.role === 'host') this.sync();
    else this.greet();
  }

  private receive(message: Message, from: unknown): void {
    const { record } = this;
    if (message.t === 'hello') {
      if (record.role === 'host') this.admit(message, from);
      return;
    }
    if (message.t === 'full') {
      if (record.role === 'guest') {
        this.finish('Esta partida ya tiene dos jugadores');
        this.table.refresh();
      }
      return;
    }
    if (message.t === 'sync') {
      if (record.role === 'guest') this.adopt(message);
      return;
    }
    if (!this.connected || message.t === 'ping') return;
    if (message.t === 'bye') {
      this.finish('Tu rival ha salido de la partida');
      this.table.refresh();
      return;
    }
    if (message.round !== record.round) return;

    const { ply } = this.stamp();
    switch (message.t) {
      case 'move':
        // La jugada del rival rechaza la oferta propia.
        if (this.offered === record.role) this.offered = null;
        this.undoAsked = null;
        // ply cuenta la propia jugada enviada.
        if (message.ply !== ply + 1 || !this.table.move(message.move, message.left)) this.repair();
        break;
      case 'resign':
      case 'flag':
        if (!this.table.concede(message.t)) this.repair();
        break;
      case 'offer':
        if (message.ply !== ply || this.table.isOver()) break;
        if (this.offered === record.role) {
          // Los dos las han ofrecido a la vez.
          if (record.role === 'host') this.agree();
          break;
        }
        this.offered = record.role === 'host' ? 'guest' : 'host';
        this.table.notify('Tu rival ofrece tablas.', {
          label: 'Aceptar',
          run: () => {
            if (this.offered && this.offered !== record.role) this.acceptDraw();
          },
        });
        break;
      case 'undo':
        if (message.ply !== ply || this.table.isOver()) break;
        this.undoAsked = record.role === 'host' ? 'guest' : 'host';
        this.table.notify('Tu rival pide deshacer su jugada.', {
          label: 'Permitir',
          run: () => this.allowUndo(),
        });
        break;
      case 'undo-ok':
        if (record.role !== 'host') break;
        if (this.undoAsked === 'host' && message.ply === ply) this.takeBack(record.color);
        else this.sync();
        break;
      case 'accept':
        if (record.role !== 'host') break;
        if (this.offered === 'host' && !this.table.isOver()) this.agree();
        else this.sync();
        break;
      case 'rematch':
        if (!this.table.isOver()) {
          this.repair();
          break;
        }
        this.rematch.rival = true;
        if (this.rematch.mine) this.startRematch();
        else {
          this.table.notify('Tu rival quiere la revancha.', {
            label: 'Aceptar',
            run: () => this.requestRematch(),
          });
        }
        break;
    }
  }

  /** Solo el anfitrión da las tablas por firmadas, para que no haya dos versiones. */
  private acceptDraw(): void {
    if (this.record.role === 'host') this.agree();
    else this.link.send({ ...this.stamp(), t: 'accept' });
  }

  /** Como con las tablas, solo el anfitrión cambia la partida. */
  private allowUndo(): void {
    if (!this.undoAsked || this.undoAsked === this.record.role || !this.connected) return;
    if (this.record.role === 'host') this.takeBack(opposite(this.record.color));
    else this.link.send({ ...this.stamp(), t: 'undo-ok' });
  }

  private takeBack(color: Color): void {
    this.offered = this.undoAsked = null;
    this.table.takeBack(color);
    this.sync();
  }

  private agree(): void {
    this.offered = this.undoAsked = null;
    this.table.agreeDraw();
    this.sync();
  }

  private startRematch(): void {
    const { record, rematch } = this;
    if (record.role !== 'host' || !rematch.mine || !rematch.rival) return;
    this.rematch = { mine: false, rival: false };
    this.offered = this.undoAsked = null;
    record.round++;
    record.color = opposite(record.color);
    record.state = EMPTY;
    this.table.load(record);
    this.sync();
  }

  private admit(hello: Extract<Message, { t: 'hello' }>, from: unknown): void {
    const { record } = this;
    if (record.token !== null && record.token !== hello.token) {
      this.link.reject(from, { t: 'full' });
      return;
    }
    const first = record.token === null;
    record.token = hello.token;
    this.link.accept(from);
    this.connected = true;
    this.offered = this.undoAsked = null;
    const state = this.table.state();
    record.state =
      hello.round === record.round ? merge(state, hello.state, opposite(record.color)) : state;
    this.table.load(record);
    this.sync();
    if (this.rematch.mine) this.link.send({ ...this.stamp(), t: 'rematch' });
    if (first) this.table.notify('Tu rival ha entrado.');
  }

  private adopt(sync: Extract<Message, { t: 'sync' }>): void {
    const { record } = this;
    if (sync.round !== record.round) this.rematch = { mine: false, rival: false };
    this.offered = this.undoAsked = null;
    const next = { round: sync.round, color: sync.color, time: sync.time, state: sync.state };
    if (!this.table.load({ ...record, ...next })) {
      this.finish('No se ha podido cargar la partida del rival');
      this.table.refresh();
      return;
    }
    const reconnected = !this.connected;
    Object.assign(record, next);
    this.connected = true;
    this.table.refresh();
    if (reconnected && this.rematch.mine) this.link.send({ ...this.stamp(), t: 'rematch' });
  }
}
