import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Game } from '../game/game';
import { Engine, parseUci } from './engine';
import { HINT_LEVEL, LEVELS } from './levels';

/** Sustituye al Web Worker por el mismo motor ejecutado con Node. */
class NodeWorker {
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  private child = spawn(process.execPath, [
    createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js'),
  ]);
  constructor() {
    let buffer = '';
    this.child.stdout.on('data', (chunk) => {
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop()!;
      for (const data of lines) this.onmessage?.({ data });
    });
  }
  postMessage(command: string) {
    this.child.stdin.write(`${command}\n`);
  }
  terminate() {
    this.child.kill();
  }
}

describe('Engine', () => {
  let engine: Engine;
  beforeAll(() => {
    vi.stubGlobal('Worker', NodeWorker);
    engine = new Engine('');
  });
  afterAll(() => {
    (engine as unknown as { reset(): void }).reset();
    vi.unstubAllGlobals();
  });

  it('interpreta jugadas UCI', () => {
    expect(parseUci('e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
    expect(parseUci('(none)')).toBeNull();
  });

  it('encuentra un mate en una', async () => {
    const best = await engine.bestMove(['f2f3', 'e7e5', 'g2g4'], HINT_LEVEL);
    expect(best).toMatchObject({ from: 'd8', to: 'h4' });
  }, 30_000);

  it('todos los niveles devuelven jugadas legales, también en cola', async () => {
    const results = await Promise.all(LEVELS.map((level) => engine.bestMove(['e2e4'], level, 200)));
    for (const move of results) {
      const game = new Game();
      game.play({ from: 'e2', to: 'e4' });
      expect(game.play(move!)).not.toBeNull();
    }
  }, 30_000);
});
