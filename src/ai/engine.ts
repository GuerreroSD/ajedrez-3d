import type { MoveInput, PromotionPiece, Square } from '../game/game';
import type { Level } from './levels';

const LOAD_TIMEOUT = 30_000;
const SEARCH_MARGIN = 10_000;

export function parseUci(text: string): MoveInput | null {
  const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(text);
  if (!match) return null;
  return {
    from: match[1] as Square,
    to: match[2] as Square,
    promotion: match[3] as PromotionPiece | undefined,
  };
}

/** Stockfish en un Web Worker, manejado con el protocolo UCI. */
export class Engine {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<(line: string) => void>();
  private fail: (error: Error) => void = () => {};

  constructor(private url: string) {}

  /** Mejor jugada para la lista de jugadas dada (UCI). Las búsquedas se hacen de una en una. */
  bestMove(moves: string[], level: Level, maxTime = Infinity): Promise<MoveInput | null> {
    const search = this.queue.then(() => this.search(moves, level, maxTime));
    this.queue = search.catch(() => {});
    return search;
  }

  /** Pide terminar ya la búsqueda en curso. */
  stop(): void {
    this.worker?.postMessage('stop');
  }

  private async search(
    moves: string[],
    level: Level,
    maxTime: number,
  ): Promise<MoveInput | null> {
    this.ready ??= this.start();
    try {
      await this.ready;
      const movetime = Math.max(30, Math.round(Math.min(level.movetime, maxTime)));
      this.send(`setoption name Skill Level value ${level.skill}`);
      this.send(`position startpos${moves.length ? ` moves ${moves.join(' ')}` : ''}`);
      const line = await this.request(
        `go depth ${level.depth} movetime ${movetime}`,
        (text) => text.startsWith('bestmove'),
        movetime + SEARCH_MARGIN,
      );
      return parseUci(line.split(' ')[1] ?? '');
    } catch (error) {
      this.reset(); // El siguiente intento arrancará un motor nuevo.
      throw error;
    }
  }

  private async start(): Promise<void> {
    const worker = new Worker(this.url);
    this.worker = worker;
    worker.onmessage = ({ data }) => {
      for (const line of String(data).split('\n')) {
        for (const listener of [...this.listeners]) listener(line.trim());
      }
    };
    worker.onerror = (event) => this.fail(new Error(event.message || 'Fallo del motor'));
    await this.request('uci', (line) => line === 'uciok', LOAD_TIMEOUT);
    await this.request('isready', (line) => line === 'readyok', LOAD_TIMEOUT);
  }

  private send(command: string): void {
    this.worker?.postMessage(command);
  }

  private request(
    command: string,
    matches: (line: string) => boolean,
    timeout: number,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        this.listeners.delete(listener);
        this.fail = () => {};
      };
      const listener = (line: string) => {
        if (!matches(line)) return;
        cleanup();
        resolve(line);
      };
      this.fail = (error) => {
        cleanup();
        reject(error);
      };
      const timer = setTimeout(() => this.fail(new Error('El motor no responde')), timeout);
      this.listeners.add(listener);
      this.send(command);
    });
  }

  private reset(): void {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.listeners.clear();
  }
}
