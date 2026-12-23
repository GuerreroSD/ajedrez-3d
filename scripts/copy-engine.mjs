// Copia Stockfish (GPL-3.0) y las licencias desde node_modules para servirlos junto al juego.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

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

// PeerJS se empaqueta junto con sus dependencias: sus licencias van en un solo archivo.
const notices = ['peerjs', '@msgpack/msgpack', 'eventemitter3', 'peerjs-js-binarypack', 'webrtc-adapter', 'sdp'];
writeFileSync(
  new URL('public/licenses/peerjs.txt', root),
  notices.map((name) => `${name}\n\n${license(name)}`).join('\n\n----------\n\n'),
);

function license(name) {
  const folder = new URL(`node_modules/${name}/`, root);
  for (const file of ['LICENSE', 'LICENSE.md']) {
    try {
      return readFileSync(new URL(file, folder), 'utf8').trim();
    } catch {
      // Se prueba el siguiente nombre.
    }
  }
  const { license: type, author } = JSON.parse(readFileSync(new URL('package.json', folder), 'utf8'));
  return `Licencia ${type}. ${typeof author === 'string' ? author : (author?.name ?? '')}`;
}
