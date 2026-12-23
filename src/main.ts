import './style.css';
import { Sounds } from './audio/sounds';
import { Engine } from './ai/engine';
import { HINT_LEVEL, LEVELS } from './ai/levels';
import { Clock } from './game/clock';
import { type Color, Game, type MoveInput, opposite, type Square } from './game/game';
import { DEFAULT_CONFIG, loadMatch, type MatchConfig, saveMatch } from './game/storage';
import { createBoard } from './scene/board';
import { Effects } from './scene/effects';
import { Highlights } from './scene/highlights';
import { createPicker } from './scene/picker';
import { setPieceDetail } from './scene/pieces';
import { PieceSet } from './scene/pieceSet';
import { createStage, isSoftwareRendering } from './scene/stage';
import { applyTheme } from './scene/themes';
import { loadSettings, saveSettings, type Settings } from './settings';
import { ask, toast } from './ui/dialog';
import { COLOR_NAME, statusText } from './ui/messages';
import { askNewGame } from './ui/newGame';
import { Panel } from './ui/panel';
import { askPromotion } from './ui/promotion';
import { openSettings } from './ui/settingsDialog';

const AI_MIN_DELAY = 650;

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const statusLabel = document.querySelector<HTMLElement>('#status')!;

const software = isSoftwareRendering();
let settings = loadSettings(software);
// El suavizado de bordes solo se puede elegir al crear la escena.
const stage = createStage(canvas, settings.quality !== 'low');
const board = createBoard();
const pieces = new PieceSet();
const highlights = new Highlights();
const effects = new Effects();
const sounds = new Sounds();
stage.scene.add(board, pieces.group, highlights.group, effects.group);

function useSettings(next: Settings): void {
  settings = next;
  applyTheme(settings.theme, stage.scene, settings.quality !== 'low');
  stage.setQuality(settings.quality);
  setPieceDetail(settings.quality === 'low' ? 0.55 : 1, pieces.group);
  sounds.enabled = settings.sound;
  stage.invalidate();
}
useSettings(settings);
function changeSettings(next: Settings): void {
  useSettings(next);
  sounds.unlock();
  saveSettings(next);
}
for (const event of ['pointerdown', 'keydown']) {
  window.addEventListener(event, () => sounds.unlock());
}

const engine = new Engine(
  `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`,
);

let game = new Game();
let config: MatchConfig = DEFAULT_CONFIG;
let clock: Clock | null = null;
let selected: Square | null = null;
let hint: MoveInput | null = null;
let side: Color = 'w';
let thinking = false;
/** Cambia con cada posición: permite descartar respuestas tardías de la IA. */
let revision = 0;

const panel = new Panel([
  { id: 'new', icon: '✚', label: 'Nueva', run: () => void newMatch() },
  { id: 'undo', icon: '↶', label: 'Deshacer', run: undo },
  { id: 'hint', icon: '✦', label: 'Pista', run: () => void showHint() },
  { id: 'flip', icon: '⇅', label: 'Girar', run: () => look(opposite(side)) },
  { id: 'resign', icon: '⚑', label: 'Rendirse', run: () => void resign() },
  { id: 'pgn', icon: '⭳', label: 'PGN', run: () => void exportPgn() },
  { id: 'settings', icon: '⚙\uFE0E', label: 'Ajustes', run: () => void openSettings(settings, changeSettings) },
]);

// ---------------------------------------------------------------- Estado y vista

const isAiTurn = () => config.mode === 'ai' && !game.outcome && game.turn !== config.humanColor;

function names(): Record<Color, string> {
  if (config.mode === 'human') return { w: 'Blancas', b: 'Negras' };
  const ai = `IA · ${LEVELS[config.level].name}`;
  return config.humanColor === 'w' ? { w: 'Tú', b: ai } : { w: ai, b: 'Tú' };
}

/** Número de jugadas a deshacer para devolver el turno a la persona; 0 si no se puede. */
function undoCount(): number {
  const played = game.history.length;
  if (game.outcome?.reason === 'timeout') return 0;
  if (config.mode === 'human') return Math.min(played, 1);
  const count = game.turn === config.humanColor ? 2 : 1;
  return count <= played ? count : 0;
}

function refresh(): void {
  const moves = selected ? game.movesFrom(selected) : [];
  const last = game.history.at(-1);
  highlights.set({
    selected,
    quiet: moves.filter((m) => !m.captured).map((m) => m.to),
    captures: moves.filter((m) => m.captured).map((m) => m.to),
    lastMove: last ? [last.from, last.to] : [],
    check: game.inCheck ? game.kingSquare(game.turn) : null,
    hint: hint ? [hint.from, hint.to] : [],
  });
  statusLabel.textContent = statusText(game);
  panel.update(game, { side, names: names(), thinking, time: clock?.snapshot() ?? null });
  panel.setEnabled('undo', undoCount() > 0);
  panel.setEnabled('hint', !game.outcome && !isAiTurn());
  panel.setEnabled('resign', !game.outcome && game.history.length > 0);
  panel.setEnabled('pgn', game.history.length > 0);
  stage.invalidate();
}

function look(color: Color, animate = true): void {
  side = color;
  stage.viewFrom(color, animate);
  refresh();
}

function save(): void {
  saveMatch({
    version: 1,
    config,
    pgn: game.toPgn(headers()),
    declared: game.declaredOutcome,
    clock: clock?.snapshot() ?? null,
  });
}

function headers(): Record<string, string> {
  const { w, b } = names();
  const date = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    Event: 'Ajedrez 3D',
    Date: `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`,
    White: w,
    Black: b,
  };
}

// ---------------------------------------------------------------- Partida

/** Se llama tras cualquier cambio de posición o de resultado. */
function changed(): void {
  revision++;
  selected = null;
  hint = null;
  thinking = false;
  if (clock) {
    // El reloj arranca después de la primera jugada.
    if (game.outcome || game.history.length === 0) clock.stop();
    else clock.run(game.turn);
  }
  save();
  if (config.mode === 'human' && config.autoRotate && !game.outcome) look(game.turn);
  else refresh();
  if (game.outcome) void announce();
  else if (isAiTurn()) void think();
}

function play(input: MoveInput): boolean {
  if (clock?.flagged()) return false; // El intervalo del reloj cerrará la partida.
  const started = game.history.length > 0;
  const move = game.play(input);
  if (!move) return false;
  if (started) clock?.addIncrement(move.color);
  pieces.apply(game.position(), input);
  if (move.captured) {
    // Al paso, el peón capturado no está en la casilla de destino.
    const square = move.isEnPassant() ? ((move.to[0] + move.from[1]) as Square) : move.to;
    effects.capture(square, opposite(move.color));
  }
  sounds.play(move.captured ? 'capture' : 'move', 0.3);
  if (game.inCheck) {
    effects.check(game.kingSquare(game.turn)!);
    if (!game.outcome) sounds.play('check', 0.4);
  }
  if (game.outcome?.reason === 'checkmate') pieces.topple(game.kingSquare(game.turn)!);
  changed();
  return true;
}

async function tryMove(from: Square, to: Square): Promise<void> {
  const at = revision;
  const promotion = game.needsPromotion(from, to) ? await askPromotion(game.turn) : undefined;
  if (at !== revision) return;
  if (promotion === null || !play({ from, to, promotion })) {
    selected = null;
    refresh();
  }
}

async function think(): Promise<void> {
  const at = revision;
  const level = LEVELS[config.level];
  thinking = true;
  refresh();
  try {
    const pause = new Promise((resolve) => setTimeout(resolve, AI_MIN_DELAY));
    const budget = clock ? clock.remaining(game.turn) / 30 : Infinity;
    const best =
      Math.random() < level.blunder
        ? randomMove()
        : await engine.bestMove(game.history.map((m) => m.lan), level, budget);
    await pause;
    if (at !== revision) return;
    if (!best || !play(best)) throw new Error('Jugada no válida');
  } catch (error) {
    if (at !== revision) return;
    console.error(error);
    thinking = false;
    refresh();
    toast('La IA no ha respondido.', {
      label: 'Reintentar',
      run: () => {
        if (at === revision) void think();
      },
    });
  }
}

function randomMove(): MoveInput {
  const moves = [...game.position().keys()]
    .filter((square) => game.pieceAt(square)?.color === game.turn)
    .flatMap((square) => game.movesFrom(square));
  const move = moves[Math.floor(Math.random() * moves.length)];
  return { from: move.from, to: move.to, promotion: move.promotion as MoveInput['promotion'] };
}

async function showHint(): Promise<void> {
  const at = revision;
  panel.setEnabled('hint', false);
  try {
    const best = await engine.bestMove(game.history.map((m) => m.lan), HINT_LEVEL);
    if (at !== revision) return;
    hint = best;
    selected = null;
  } catch (error) {
    console.error(error);
    toast('No se ha podido calcular la pista.');
  }
  if (at === revision) refresh();
}

function undo(): void {
  const count = undoCount();
  if (count === 0) return;
  engine.stop();
  effects.clear();
  for (let i = 0; i < count; i++) {
    const move = game.undo()!;
    // Con dos jugadas, solo la última puede servir de guía a la animación.
    pieces.apply(game.position(), { from: move.to, to: move.from });
  }
  changed();
}

async function resign(): Promise<void> {
  const loser = config.mode === 'ai' ? config.humanColor : game.turn;
  const text =
    config.mode === 'ai' ? 'Ganará la IA.' : `Se rinden las ${COLOR_NAME[loser]}.`;
  const sure = await ask('¿Rendirse?', text, [
    { label: 'Seguir jugando', value: false },
    { label: 'Rendirse', value: true, primary: true },
  ]);
  if (!sure || game.outcome) return;
  engine.stop();
  game.resign(loser);
  changed();
}

async function announce(): Promise<void> {
  const at = revision;
  sounds.play('end', 0.5);
  await new Promise((resolve) => setTimeout(resolve, 1600));
  if (at !== revision || document.querySelector('dialog')) return;
  const winner = game.outcome!.winner;
  const title =
    winner === null
      ? 'Tablas'
      : config.mode === 'human'
        ? `Ganan las ${COLOR_NAME[winner]}`
        : winner === config.humanColor
          ? '¡Has ganado!'
          : 'Ha ganado la IA';
  const again = await ask(title, `${statusText(game)}.`, [
    { label: 'Ver tablero', value: false },
    { label: 'Nueva partida', value: true, primary: true },
  ]);
  if (again) void newMatch();
}

async function newMatch(): Promise<void> {
  const next = await askNewGame(config);
  if (!next) return;
  engine.stop();
  effects.clear();
  config = next;
  game = new Game();
  clock = config.time ? new Clock(config.time) : null;
  pieces.apply(game.position());
  look(config.mode === 'ai' ? config.humanColor : 'w');
  changed();
}

async function exportPgn(): Promise<void> {
  const pgn = game.toPgn(headers());
  const choice = await ask('Exportar partida', 'El formato PGN se abre en cualquier programa de ajedrez.', [
    { label: 'Copiar', value: 'copy' },
    { label: 'Descargar', value: 'download', primary: true },
  ]);
  if (choice === 'copy') {
    try {
      await navigator.clipboard.writeText(pgn);
      toast('PGN copiado.');
    } catch {
      toast('El navegador no ha permitido copiar. Prueba a descargarlo.');
    }
  } else if (choice === 'download') {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([pgn], { type: 'application/x-chess-pgn' }));
    link.download = 'partida.pgn';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

// ---------------------------------------------------------------- Entrada

const isOwn = (square: Square) =>
  !game.outcome && !isAiTurn() && game.pieceAt(square)?.color === game.turn;
const canMove = (square: Square) => isOwn(square) && game.movesFrom(square).length > 0;
const isTarget = (square: Square) =>
  selected !== null && game.movesFrom(selected).some((move) => move.to === square);

createPicker(
  canvas,
  stage.camera,
  { pieces: pieces.group, board },
  {
    click(squares) {
      const target = squares.find(isTarget);
      if (selected && target) {
        void tryMove(selected, target);
        return;
      }
      // Una pieza alta sin jugadas no debe tapar a la que sí puede moverse.
      const own = squares.find(canMove) ?? squares.find(isOwn) ?? null;
      selected = own === selected ? null : own;
      refresh();
    },
    hover(squares) {
      canvas.style.cursor = squares.some((s) => isOwn(s) || isTarget(s)) ? 'pointer' : 'grab';
    },
  },
);

setInterval(() => {
  if (!clock) return;
  panel.updateClocks(clock.snapshot());
  const loser = clock.flagged();
  if (loser && !game.outcome) {
    engine.stop();
    game.flag(loser);
    changed();
  }
}, 100);

window.addEventListener('pagehide', save);

// ---------------------------------------------------------------- Arranque

async function begin(): Promise<void> {
  const saved = loadMatch();
  if (saved) {
    ({ game, config } = saved);
    clock = config.time ? new Clock(config.time, saved.clock ?? undefined) : null;
  }
  pieces.apply(game.position(), undefined, false);
  look(config.mode === 'ai' ? config.humanColor : 'w', false);
  stage.start((dt) => {
    const moving = pieces.tick(dt);
    return effects.tick(dt) || moving;
  });

  if (!saved || game.outcome || game.history.length === 0) {
    await newMatch();
  } else if (clock) {
    // El reloj espera a que la persona esté lista.
    await ask('Partida en pausa', statusText(game), [
      { label: 'Continuar', value: true, primary: true },
    ]);
    if (revision === 0) changed();
  }
  if (revision === 0 && !game.outcome) changed();
}

void begin();
if (software) {
  toast('El navegador no usa la tarjeta gráfica: activa la aceleración por hardware para que vaya fluido.', {
    label: 'Entendido',
    run() {},
  });
}

if (import.meta.env.DEV) {
  void import('./dev').then(({ installDevTools }) => installDevTools(canvas, stage));
}
