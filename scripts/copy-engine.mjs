// Copia Stockfish (GPL-3.0) y las licencias desde node_modules para servirlos junto al juego.
import { copyFileSync, mkdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
for (const folder of ['engine', 'licenses']) {
  mkdirSync(new URL(`public/${folder}/`, root), { recursive: true });
}
for (const [from, to] of [
  ['node_modules/stockfish/bin/stockfish-19-lite-single.js', 'engine/stockfish-19-lite-single.js'],
  ['node_modules/stockfish/bin/stockfish-19-lite-single.wasm', 'engine/stockfish-19-lite-single.wasm'],
  ['node_modules/stockfish/Copying.txt', 'engine/LICENSE-stockfish.txt'],
  ['LICENSE', 'licenses/ajedrez-3d.txt'],
  ['node_modules/three/LICENSE', 'licenses/three.txt'],
  ['node_modules/chess.js/LICENSE', 'licenses/chess.js.txt'],
]) {
  copyFileSync(new URL(from, root), new URL(`public/${to}`, root));
}
