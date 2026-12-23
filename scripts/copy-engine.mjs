// Copia Stockfish (GPL-3.0) desde node_modules para servirlo junto al juego.
import { copyFileSync, mkdirSync } from 'node:fs';

const source = new URL('../node_modules/stockfish/', import.meta.url);
const target = new URL('../public/engine/', import.meta.url);
mkdirSync(target, { recursive: true });
for (const [from, to] of [
  ['bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
  ['Copying.txt', 'LICENSE-stockfish.txt'],
]) {
  copyFileSync(new URL(from, source), new URL(to, target));
}
