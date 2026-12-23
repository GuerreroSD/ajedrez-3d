import type { DataConnection, Peer } from 'peerjs';
import type { Message } from './protocol';

export type Role = 'host' | 'guest';

export interface LinkEvents {
  /** El invitado ha abierto la conexión y debe presentarse. */
  open(): void;
  /** `from` identifica la conexión, para aceptarla o rechazarla. */
  message(data: unknown, from: unknown): void;
  down(): void;
}

/** Canal con el rival. Las pruebas usan uno en memoria. */
export interface Link {
  send(message: Message): void;
  accept(from: unknown): void;
  reject(from: unknown, message: Message): void;
  close(): void;
}

export type LinkFactory = (role: Role, room: string, events: LinkEvents) => Link;

const PREFIX = 'ajedrez3d-';
const TICK = 3000;
const SILENCE = 12_000;
const HANDSHAKE = 15_000;

/**
 * Conexión directa entre navegadores (WebRTC). El servicio público de PeerJS solo los pone en
 * contacto. Una revisión periódica rehace lo que se haya caído.
 */
export class PeerLink implements Link {
  private peer: Peer | null = null;
  private active: DataConnection | null = null;
  /** Conexiones que aún no han completado el saludo, con su hora de inicio. */
  private pending = new Map<DataConnection, number>();
  private lastSeen = 0;
  private closed = false;
  private creating = false;
  private timer = setInterval(() => void this.tick(), TICK);

  constructor(
    private role: Role,
    private room: string,
    private events: LinkEvents,
  ) {
    void this.tick();
  }

  send(message: Message): void {
    if (this.active?.open) void this.active.send(message);
  }

  accept(from: unknown): void {
    const conn = from as DataConnection;
    this.pending.delete(conn);
    if (this.active === conn) return;
    const old = this.active;
    this.active = conn;
    this.lastSeen = Date.now();
    old?.close();
  }

  reject(from: unknown, message: Message): void {
    const conn = from as DataConnection;
    void conn.send(message);
    setTimeout(() => conn.close(), 1000);
  }

  close(): void {
    this.closed = true;
    clearInterval(this.timer);
    this.peer?.destroy();
  }

  private async tick(): Promise<void> {
    if (this.closed) return;
    const now = Date.now();
    if (this.active) {
      if (now - this.lastSeen > SILENCE) this.drop(this.active);
      else this.send({ t: 'ping' });
    }
    for (const [conn, since] of this.pending) {
      if (now - since > HANDSHAKE) this.drop(conn);
    }
    if (!this.peer || this.peer.destroyed) await this.create();
    else if (this.peer.disconnected) this.peer.reconnect();
    else this.dial();
  }

  private async create(): Promise<void> {
    if (this.creating) return;
    this.creating = true;
    try {
      const { Peer } = await import('peerjs');
      if (this.closed) return;
      const peer =
        this.role === 'host' ? new Peer(PREFIX + this.room, { debug: 0 }) : new Peer({ debug: 0 });
      this.peer = peer;
      peer.on('open', () => this.dial());
      peer.on('connection', (conn) => {
        if (this.role === 'host') this.watch(conn);
        else conn.close();
      });
      peer.on('error', (error) => {
        // Si el rival no está, se vuelve a llamar en la próxima revisión.
        if (error.type === 'peer-unavailable') {
          for (const conn of this.pending.keys()) this.drop(conn);
        }
      });
    } catch (error) {
      console.error(error); // Sin red no se puede cargar; se reintenta en la próxima revisión.
    } finally {
      this.creating = false;
    }
  }

  private dial(): void {
    if (this.role !== 'guest' || this.active || this.pending.size > 0 || !this.peer?.open) return;
    const conn = this.peer.connect(PREFIX + this.room, { reliable: true, serialization: 'json' });
    if (conn) this.watch(conn);
  }

  private watch(conn: DataConnection): void {
    this.pending.set(conn, Date.now());
    conn.on('open', () => {
      if (this.role !== 'guest' || this.closed) return;
      this.accept(conn);
      this.events.open();
    });
    conn.on('data', (data) => {
      if (this.closed) return;
      if (conn === this.active) this.lastSeen = Date.now();
      this.events.message(data, conn);
    });
    conn.on('close', () => this.drop(conn));
    conn.on('error', () => this.drop(conn));
  }

  private drop(conn: DataConnection): void {
    this.pending.delete(conn);
    const wasActive = conn === this.active;
    if (wasActive) this.active = null;
    conn.close();
    if (wasActive && !this.closed) this.events.down();
  }
}
