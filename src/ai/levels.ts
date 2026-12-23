export interface Level {
  name: string;
  /** "Skill Level" de Stockfish, de 0 a 20. */
  skill: number;
  depth: number;
  movetime: number;
  /** Probabilidad de jugar al azar, para que los primeros niveles sean asequibles. */
  blunder: number;
}

export const LEVELS: Level[] = [
  { name: 'Principiante', skill: 0, depth: 1, movetime: 200, blunder: 0.35 },
  { name: 'Fácil', skill: 0, depth: 2, movetime: 200, blunder: 0.12 },
  { name: 'Medio', skill: 4, depth: 5, movetime: 400, blunder: 0 },
  { name: 'Avanzado', skill: 10, depth: 9, movetime: 700, blunder: 0 },
  { name: 'Experto', skill: 16, depth: 14, movetime: 1200, blunder: 0 },
  { name: 'Maestro', skill: 20, depth: 30, movetime: 2000, blunder: 0 },
];

export const HINT_LEVEL: Level = { name: 'Pista', skill: 20, depth: 18, movetime: 800, blunder: 0 };
