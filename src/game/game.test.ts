import { describe, expect, it } from 'vitest';
import { Game, type MoveInput, type Square } from './game';

function playAll(game: Game, moves: string): void {
  for (const text of moves.split(' ')) {
    const input = {
      from: text.slice(0, 2) as Square,
      to: text.slice(2, 4) as Square,
      promotion: (text[4] || undefined) as MoveInput['promotion'],
    };
    expect(game.play(input), text).not.toBeNull();
  }
}

describe('Game', () => {
  it('empieza con 32 piezas y 20 jugadas posibles', () => {
    const game = new Game();
    const position = game.position();
    expect(position.size).toBe(32);
    const total = [...position.keys()].reduce((n, sq) => n + game.movesFrom(sq).length, 0);
    expect(total).toBe(20);
  });

  it('rechaza jugadas ilegales sin alterar la partida', () => {
    const game = new Game();
    const fen = game.fen;
    expect(game.play({ from: 'e2', to: 'e5' })).toBeNull();
    expect(game.play({ from: 'e7', to: 'e5' })).toBeNull();
    expect(game.fen).toBe(fen);
  });

  it('detecta el jaque mate', () => {
    const game = new Game();
    playAll(game, 'f2f3 e7e5 g2g4 d8h4');
    expect(game.outcome).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(game.movesFrom('a2')).toEqual([]);
  });

  it('permite el enroque corto y mueve la torre', () => {
    const game = new Game();
    playAll(game, 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1g1');
    expect(game.pieceAt('f1')).toMatchObject({ type: 'r', color: 'w' });
    expect(game.kingSquare('w')).toBe('g1');
  });

  it('no permite enrocar a través de un jaque', () => {
    const game = new Game('4kr2/8/8/8/8/8/8/4K2R w K - 0 1');
    expect(game.movesFrom('e1').some((m) => m.to === 'g1')).toBe(false);
  });

  it('captura al paso solo en la jugada inmediata', () => {
    const game = new Game();
    playAll(game, 'e2e4 a7a6 e4e5 d7d5 e5d6');
    expect(game.pieceAt('d5')).toBeUndefined();
    expect(game.captured().w).toEqual(['p']);

    const late = new Game();
    playAll(late, 'e2e4 a7a6 e4e5 d7d5 h2h3 h7h6');
    expect(late.play({ from: 'e5', to: 'd6' })).toBeNull();
  });

  it('exige elegir pieza al promocionar', () => {
    const game = new Game('7k/P7/8/8/8/8/8/K7 w - - 0 1');
    expect(game.needsPromotion('a7', 'a8')).toBe(true);
    expect(game.play({ from: 'a7', to: 'a8' })).toBeNull();
    playAll(game, 'a7a8n');
    expect(game.pieceAt('a8')).toMatchObject({ type: 'n', color: 'w' });
  });

  it('detecta los distintos tipos de tablas', () => {
    expect(new Game('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').outcome?.reason).toBe('stalemate');
    expect(new Game('7k/8/6K1/8/8/8/8/8 w - - 0 1').outcome?.reason).toBe('material');
    expect(new Game('7k/8/6K1/8/8/8/8/R7 w - - 100 90').outcome?.reason).toBe('fifty');
    const game = new Game();
    playAll(game, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
    expect(game.outcome).toEqual({ winner: null, reason: 'repetition' });
  });

  it('deshace jugadas y finales declarados', () => {
    const game = new Game();
    const fen = game.fen;
    playAll(game, 'e2e4');
    game.resign('b');
    expect(game.outcome).toEqual({ winner: 'w', reason: 'resign' });
    game.undo();
    expect(game.fen).toBe(fen);
    expect(game.outcome).toBeNull();
  });

  it('al agotarse el tiempo gana el rival, salvo si solo tiene el rey', () => {
    const game = new Game();
    game.flag('w');
    expect(game.outcome).toEqual({ winner: 'b', reason: 'timeout' });
    const bare = new Game('7k/8/6K1/8/8/8/8/R7 w - - 0 1');
    bare.flag('w');
    expect(bare.outcome).toEqual({ winner: null, reason: 'timeout' });
  });

  it('exporta e importa PGN conservando el historial', () => {
    const game = new Game();
    playAll(game, 'e2e4 e7e5 g1f3');
    const pgn = game.toPgn({ White: 'Ana' });
    expect(pgn).toContain('[White "Ana"]');
    const copy = Game.fromPgn(pgn);
    expect(copy.fen).toBe(game.fen);
    expect(copy.history).toHaveLength(3);
  });

  it('calcula el balance de material', () => {
    const game = new Game();
    playAll(game, 'e2e4 d7d5 e4d5');
    expect(game.materialBalance()).toBe(1);
  });
});
