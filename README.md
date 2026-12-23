# Ajedrez 3D

Juego de ajedrez en 3D para el navegador, hecho con TypeScript, Three.js y chess.js.

**[Jugar en el navegador](https://guerrerosd.github.io/ajedrez-3d/)**

- Partidas contra la IA (Stockfish, seis niveles), entre dos personas en el mismo equipo u online
  enviando un enlace.
- Reglas completas: enroque, captura al paso, promoción, mate y todos los tipos de tablas.
- Reloj opcional, pistas, deshacer, historial y exportación a PGN.
- La partida se guarda sola y se puede continuar después.
- Tres aspectos (madera, mármol y noche), sonido y ajuste de calidad gráfica.

## Uso

Requiere Node.js 22 o superior.

```sh
npm install
npm run dev      # juego en http://localhost:5173
npm test         # pruebas
npm run build    # versión para publicar, en dist/
npm run deploy   # compila y publica en GitHub Pages (rama gh-pages)
```

Clic en una pieza y en su destino para mover; arrastrar para girar la cámara; rueda o
pellizco para acercar.

## Partidas online

En «Nueva partida» elige «Online» y envía el enlace a tu rival. Los dos navegadores se conectan
directamente (WebRTC), sin servidor de juego: cada uno puede conocer la dirección IP del otro, y
el [servicio público de PeerJS](https://peerjs.com) solo los pone en contacto. Si se corta la
conexión o se recarga la página, la partida continúa donde estaba. Algunas redes muy restrictivas
(empresas, centros educativos) pueden impedir la conexión.

## Organización

| Carpeta | Contenido |
| --- | --- |
| `src/game` | Reglas, reloj y guardado, sin dependencias gráficas |
| `src/ai` | Comunicación con Stockfish y niveles |
| `src/scene` | Tablero, piezas, cámara, temas y efectos 3D |
| `src/net` | Partidas online: conexión, mensajes y sincronización |
| `src/ui` | Panel y diálogos |
| `src/audio` | Sonidos sintetizados |

## Licencia

[GPL-3.0](LICENSE). Copyright (C) 2026 Luis.

### Software de terceros

La IA es [Stockfish.js](https://github.com/nmrugg/stockfish.js), con licencia GPL-3.0. No está
incluida en este repositorio: `npm install` la descarga y `npm run dev` o `npm run build` la
copian a `public/engine` junto con su licencia. También se usan
[Three.js](https://github.com/mrdoob/three.js) (MIT),
[PeerJS](https://github.com/peers/peerjs) (MIT) y [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause).
