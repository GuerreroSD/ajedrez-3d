import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { DEFAULT_CONFIG, parseMatch, type SavedMatch } from './storage';

function saved(game: Game): SavedMatch {
  return {
    version: 1,
    config: DEFAULT_CONFIG,
    pgn: game.toPgn(),
    declared: game.declaredOutcome,
    clock: null,
  };
}

describe('parseMatch', () => {
  it('recupera la partida, su historial y un abandono', () => {
    const game = new Game();
    game.play({ from: 'e2', to: 'e4' });
    game.resign('b');
    const restored = parseMatch(JSON.stringify(saved(game)))!;
    expect(restored.game.fen).toBe(game.fen);
    expect(restored.game.history).toHaveLength(1);
    expect(restored.game.outcome).toEqual({ winner: 'w', reason: 'resign' });
  });

  it('recupera una partida sin jugadas', () => {
    expect(parseMatch(JSON.stringify(saved(new Game())))?.game.fen).toBe(new Game().fen);
  });

  it('ignora datos dañados o ausentes', () => {
    expect(parseMatch(null)).toBeNull();
    expect(parseMatch('{no es json')).toBeNull();
    expect(parseMatch('{"version":1}')).toBeNull();
    expect(parseMatch(JSON.stringify({ ...saved(new Game()), pgn: '1. e9' }))).toBeNull();
  });
});
