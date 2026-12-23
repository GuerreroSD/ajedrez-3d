import type { Color } from './game';

export interface TimeControl {
  /** Tiempo inicial por jugador, en segundos. */
  base: number;
  /** Segundos que se suman tras cada jugada. */
  increment: number;
}

/** Reloj de ajedrez. Recibe la hora desde fuera para poder probarlo. */
export class Clock {
  private left: Record<Color, number>;
  private running: Color | null = null;
  private since = 0;

  constructor(
    readonly control: TimeControl,
    left?: Record<Color, number>,
    private now: () => number = () => performance.now(),
  ) {
    this.left = left ? { ...left } : { w: control.base * 1000, b: control.base * 1000 };
  }

  remaining(color: Color): number {
    const used = this.running === color ? this.now() - this.since : 0;
    return Math.max(0, this.left[color] - used);
  }

  run(color: Color): void {
    this.stop();
    this.running = color;
    this.since = this.now();
  }

  stop(): void {
    if (this.running) this.left[this.running] = this.remaining(this.running);
    this.running = null;
  }

  /** Ajusta el tiempo de un jugador al que indica su propio reloj. */
  set(color: Color, ms: number): void {
    this.left[color] = ms;
    if (this.running === color) this.since = this.now();
  }

  addIncrement(color: Color): void {
    this.left[color] += this.control.increment * 1000;
  }

  /** Color al que se le ha agotado el tiempo, si lo hay. */
  flagged(): Color | null {
    return this.running && this.remaining(this.running) <= 0 ? this.running : null;
  }

  snapshot(): Record<Color, number> {
    return { w: this.remaining('w'), b: this.remaining('b') };
  }
}

export function formatTime(ms: number): string {
  if (ms < 10_000) return (Math.floor(ms / 100) / 10).toFixed(1);
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
