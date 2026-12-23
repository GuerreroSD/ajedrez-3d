import { describe, expect, it } from 'vitest';
import { Clock, formatTime } from './clock';

describe('Clock', () => {
  it('descuenta solo a quien tiene el turno y suma el incremento', () => {
    let now = 0;
    const clock = new Clock({ base: 60, increment: 2 }, undefined, () => now);
    clock.run('w');
    now = 5000;
    clock.addIncrement('w');
    clock.run('b');
    now = 8000;
    expect(clock.snapshot()).toEqual({ w: 57_000, b: 57_000 });
    clock.stop();
    now = 99_000;
    expect(clock.remaining('b')).toBe(57_000);
  });

  it('avisa cuando se agota el tiempo y nunca baja de cero', () => {
    let now = 0;
    const clock = new Clock({ base: 1, increment: 0 }, undefined, () => now);
    clock.run('b');
    expect(clock.flagged()).toBeNull();
    now = 1500;
    expect(clock.flagged()).toBe('b');
    expect(clock.remaining('b')).toBe(0);
  });

  it('da formato al tiempo', () => {
    expect(formatTime(300_000)).toBe('5:00');
    expect(formatTime(61_000)).toBe('1:01');
    expect(formatTime(9_450)).toBe('9.4');
  });
});
