# Ajedrez 3D

Juego de ajedrez en 3D para el navegador, hecho con TypeScript, Three.js y chess.js.

- Partidas contra la IA (Stockfish, seis niveles) o entre dos personas en el mismo equipo.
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
```

Clic en una pieza y en su destino para mover; arrastrar para girar la cámara; rueda o
pellizco para acercar.

## Organización

| Carpeta | Contenido |
| --- | --- |
| `src/game` | Reglas, reloj y guardado, sin dependencias gráficas |
| `src/ai` | Comunicación con Stockfish y niveles |
| `src/scene` | Tablero, piezas, cámara, temas y efectos 3D |
| `src/ui` | Panel y diálogos |
| `src/audio` | Sonidos sintetizados |

## Software de terceros

La IA es [Stockfish.js](https://github.com/nmrugg/stockfish.js), con licencia GPL-3.0. No está
incluida en este repositorio: `npm install` la descarga y `npm run dev` o `npm run build` la
copian a `public/engine` junto con su licencia.
