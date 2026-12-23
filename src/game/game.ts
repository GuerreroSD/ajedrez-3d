import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export type { Color, Move, PieceSymbol, Square };

export interface PieceInfo {
  type: PieceSymbol;
  color: Color;
}

export type Position = Map<Square, PieceInfo>;
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface MoveInput {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

export type EndReason =
  | 'checkmate'
  | 'stalemate'
  | 'repetition'
  | 'material'
  | 'fifty'
  | 'timeout'
  | 'resign'
  | 'agreement';

export interface Outcome {
  /** null si son tablas. */
  winner: Color | null;
  reason: EndReason;
}

export const opposite = (color: Color): Color => (color === 'w' ? 'b' : 'w');

/** Interpreta una jugada como e2e4 o e7e8q. */
export function parseLan(move: string): MoveInput {
  return {
    from: move.slice(0, 2) as Square,
    to: move.slice(2, 4) as Square,
    promotion: (move[4] as PromotionPiece | undefined) ?? undefined,
  };
}

/** Estado y reglas de una partida. No sabe nada de gráficos ni de la interfaz. */
export class Game {
  private chess = new Chess();
  /** Final que no depende del tablero: tiempo agotado o abandono. */
  private declared: Outcome | null = null;

  constructor(fen?: string) {
    if (fen) this.chess.load(fen);
  }

  get turn(): Color {
    return this.chess.turn();
  }

  get fen(): string {
    return this.chess.fen();
  }

  get inCheck(): boolean {
    return this.chess.inCheck();
  }

  get history(): Move[] {
    return this.chess.history({ verbose: true });
  }

  get outcome(): Outcome | null {
    if (this.declared) return this.declared;
    if (this.chess.isCheckmate()) return { winner: opposite(this.turn), reason: 'checkmate' };
    if (this.chess.isStalemate()) return { winner: null, reason: 'stalemate' };
    if (this.chess.isInsufficientMaterial()) return { winner: null, reason: 'material' };
    if (this.chess.isThreefoldRepetition()) return { winner: null, reason: 'repetition' };
    if (this.chess.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty' };
    return null;
  }

  position(): Position {
    const position: Position = new Map();
    for (const row of this.chess.board()) {
      for (const cell of row) {
        if (cell) position.set(cell.square, { type: cell.type, color: cell.color });
      }
    }
    return position;
  }

  pieceAt(square: Square): PieceInfo | undefined {
    return this.chess.get(square);
  }

  kingSquare(color: Color): Square | undefined {
    return this.chess.findPiece({ type: 'k', color })[0];
  }

  movesFrom(square: Square): Move[] {
    return this.outcome ? [] : this.chess.moves({ square, verbose: true });
  }

  needsPromotion(from: Square, to: Square): boolean {
    return this.movesFrom(from).some((move) => move.to === to && move.isPromotion());
  }

  /** Juega y devuelve la jugada, o null si es ilegal o la partida ha terminado. */
  play(input: MoveInput): Move | null {
    const legal = this.movesFrom(input.from).some(
      (move) => move.to === input.to && move.promotion === input.promotion,
    );
    return legal ? this.chess.move(input) : null;
  }

  undo(): Move | null {
    this.declared = null;
    return this.chess.undo();
  }

  resign(color: Color): void {
    if (!this.outcome) this.declared = { winner: opposite(color), reason: 'resign' };
  }

  agreeDraw(): void {
    if (!this.outcome) this.declared = { winner: null, reason: 'agreement' };
  }

  /** Se agota el tiempo de `color`. Son tablas si al rival solo le queda el rey. */
  flag(color: Color): void {
    if (this.outcome) return;
    const rival = opposite(color);
    const canWin = [...this.position().values()].some((p) => p.color === rival && p.type !== 'k');
    this.declared = { winner: canWin ? rival : null, reason: 'timeout' };
  }

  /** Piezas que ha capturado cada bando. */
  captured(): Record<Color, PieceSymbol[]> {
    const result: Record<Color, PieceSymbol[]> = { w: [], b: [] };
    for (const move of this.history) {
      if (move.captured) result[move.color].push(move.captured);
    }
    return result;
  }

  /** Ventaja material de las blancas, en peones. */
  materialBalance(): number {
    const values: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    let total = 0;
    for (const { type, color } of this.position().values()) {
      total += color === 'w' ? values[type] : -values[type];
    }
    return total;
  }

  toPgn(headers: Record<string, string> = {}): string {
    const outcome = this.outcome;
    const result = !outcome
      ? '*'
      : outcome.winner === null
        ? '1/2-1/2'
        : outcome.winner === 'w'
          ? '1-0'
          : '0-1';
    for (const [key, value] of Object.entries(headers)) this.chess.setHeader(key, value);
    this.chess.setHeader('Result', result);
    return this.chess.pgn();
  }

  static fromPgn(pgn: string, declared: Outcome | null = null): Game {
    const game = new Game();
    game.chess.loadPgn(pgn);
    game.declared = declared;
    return game;
  }

  /** Reproduce jugadas como e2e4 o e7e8q; null si alguna es ilegal. */
  static fromMoves(moves: string[], declared: Outcome | null = null): Game | null {
    const game = new Game();
    for (const move of moves) {
      if (!game.play(parseLan(move))) return null;
    }
    game.declared = declared;
    return game;
  }

  get declaredOutcome(): Outcome | null {
    return this.declared;
  }
}
