import './style.css';
import { Sounds } from './audio/sounds';
import { Engine } from './ai/engine';
import { HINT_LEVEL, LEVELS } from './ai/levels';
import { Clock } from './game/clock';
import { type Color, Game, type MoveInput, opposite, parseLan, type Square } from './game/game';
import { DEFAULT_CONFIG, loadMatch, type MatchConfig, saveMatch } from './game/storage';
import { PeerLink } from './net/link';
import type { State } from './net/protocol';
import {
  forgetRecord,
  loadRecord,
  parseHash,
  roomHash,
  saveRecord,
  unfinishedRecord,
} from './net/records';
import {
  guestRecord,
  hostRecord,
  type OnlineRecord,
  OnlineSession,
  type Table,
} from './net/session';
import { createBoard } from './scene/board';
import { Effects } from './scene/effects';
import { Highlights } from './scene/highlights';
import { createPicker, type Picked } from './scene/picker';
import { setPieceDetail } from './scene/pieces';
import { PieceSet } from './scene/pieceSet';
import { createStage, isSoftwareRendering } from './scene/stage';
import { applyTheme } from './scene/themes';
import { loadSettings, saveSettings, type Settings } from './settings';
import { ask, closeDialog, toast } from './ui/dialog';
import { openInvite } from './ui/invite';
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
let online: OnlineSession | null = null;
/** Partida cuyo final ya se ha anunciado, para no repetirlo al reconectar. */
let announced: Game | null = null;

const panel = new Panel([
  { id: 'new', icon: '✚', label: 'Nueva', run: () => void newMatch() },
  { id: 'online', icon: '⚯', label: 'Tablas', run: onlineAction },
  { id: 'undo', icon: '↶', label: 'Deshacer', run: undo },
  { id: 'hint', icon: '✦', label: 'Pista', run: () => void showHint() },
  { id: 'flip', icon: '⇅', label: 'Girar', run: () => look(opposite(side)) },
  { id: 'resign', icon: '⚑', label: 'Rendirse', run: () => void resign() },
  { id: 'pgn', icon: '⭳', label: 'PGN', run: () => void exportPgn() },
  { id: 'settings', icon: '⚙\uFE0E', label: 'Ajustes', run: () => void openSettings(settings, changeSettings) },
]);

// ---------------------------------------------------------------- Estado y vista

/** ¿Puede mover ahora alguien en este navegador? */
function canPlay(): boolean {
  if (game.outcome || isAiTurn()) return false;
  return !online || (online.connected && game.turn === config.humanColor);
}

const isAiTurn = () => config.mode === 'ai' && !game.outcome && game.turn !== config.humanColor;

function names(): Record<Color, string> {
  if (config.mode === 'human') return { w: 'Blancas', b: 'Negras' };
  if (config.mode === 'online') {
    return config.humanColor === 'w' ? { w: 'Tú', b: 'Rival' } : { w: 'Rival', b: 'Tú' };
  }
  const ai = `IA · ${LEVELS[config.level].name}`;
  return config.humanColor === 'w' ? { w: 'Tú', b: ai } : { w: ai, b: 'Tú' };
}

/** Número de jugadas a deshacer para devolver el turno a la persona; 0 si no se puede. */
function undoCount(): number {
  const played = game.history.length;
  if (game.outcome?.reason === 'timeout') return 0;
  if (online && (!online.connected || game.outcome)) return 0;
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
  statusLabel.textContent = (!game.outcome && online?.status) || statusText(game);
  panel.update(game, { side, names: names(), thinking, time: clock?.snapshot() ?? null });
  panel.setEnabled('undo', undoCount() > 0);
  panel.setEnabled('hint', !game.outcome && !isAiTurn());
  panel.setEnabled('resign', !game.outcome && game.history.length > 0 && (!online || online.connected));
  panel.setVisible('hint', !online);
  panel.setVisible('online', online !== null);
  if (online) {
    const { waiting, connected, ended, rematchRequested } = online;
    if (connected) closeDialog('invite');
    panel.setLabel('online', waiting ? 'Invitar' : game.outcome ? 'Revancha' : 'Tablas');
    panel.setEnabled(
      'online',
      !ended && (waiting || (connected && !(game.outcome && rematchRequested))),
    );
  }
  panel.setEnabled('pgn', game.history.length > 0);
  stage.invalidate();
}

function look(color: Color, animate = true): void {
  side = color;
  stage.viewFrom(color, animate);
  refresh();
}

function save(): void {
  if (online) {
    if (online.ended) return;
    Object.assign(online.record, { state: sharedState(), updated: Date.now() });
    saveRecord(online.record);
    return;
  }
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
    const paused = online !== null && !online.connected;
    if (game.outcome || game.history.length === 0 || paused) clock.stop();
    else clock.run(game.turn);
  }
  save();
  if (config.mode === 'human' && config.autoRotate && !game.outcome) look(game.turn);
  else refresh();
  if (game.outcome) {
    if (announced !== game) void announce();
    announced = game;
  } else if (isAiTurn()) void think();
}

/** `remoteLeft` es el tiempo que le queda al rival según su propio reloj. */
function play(input: MoveInput, remoteLeft?: number | null): boolean {
  const remote = remoteLeft !== undefined;
  if (!remote && clock?.flagged()) return false; // El intervalo del reloj cerrará la partida.
  const started = game.history.length > 0;
  const move = game.play(input);
  if (!move) return false;
  if (remote) {
    if (clock && remoteLeft !== null) clock.set(move.color, Math.min(remoteLeft, maxTime(clock)));
  } else {
    if (started) clock?.addIncrement(move.color);
    online?.sendMove(move.lan, clock?.remaining(move.color) ?? null);
  }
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
  if (online) {
    online.requestUndo();
    return;
  }
  announced = null;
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
  const loser = config.mode === 'human' ? game.turn : config.humanColor;
  const text =
    config.mode === 'ai'
      ? 'Ganará la IA.'
      : config.mode === 'online'
        ? 'Ganará tu rival.'
        : `Se rinden las ${COLOR_NAME[loser]}.`;
  const sure = await ask('¿Rendirse?', text, [
    { label: 'Seguir jugando', value: false },
    { label: 'Rendirse', value: true, primary: true },
  ]);
  if (!sure || game.outcome) return;
  engine.stop();
  game.resign(loser);
  online?.sendEnd('resign');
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
          : config.mode === 'online'
            ? 'Ha ganado tu rival'
            : 'Ha ganado la IA';
  const session = online;
  const again = await ask(title, `${statusText(game)}.`, [
    { label: 'Ver tablero', value: false },
    { label: session && !session.ended ? 'Revancha' : 'Nueva partida', value: true, primary: true },
  ], 'result');
  if (!again) return;
  if (session && session === online && !session.ended) session.requestRematch();
  else void newMatch();
}

async function newMatch(): Promise<void> {
  if (online?.connected && !game.outcome && game.history.length > 0) {
    const sure = await ask('¿Salir de la partida online?', 'Si empiezas otra, ganará tu rival.', [
      { label: 'Seguir jugando', value: false },
      { label: 'Salir', value: true, primary: true },
    ]);
    if (!sure) return;
  }
  const next = await askNewGame(config);
  if (!next) return;
  leaveOnline();
  engine.stop();
  effects.clear();
  config = next;
  game = new Game();
  clock = config.time ? new Clock(config.time) : null;
  pieces.apply(game.position());
  if (config.mode === 'online') connect(hostRecord(config.humanColor, config.time));
  look(config.mode === 'human' ? 'w' : config.humanColor);
  changed();
  if (online) invite();
}

// ---------------------------------------------------------------- Partida online

function sharedState(): State {
  return {
    moves: game.history.map((move) => move.lan),
    declared: game.declaredOutcome,
    clock: clock?.snapshot() ?? null,
  };
}

/** Tope razonable para el reloj que comunica el rival. */
function maxTime({ control }: Clock): number {
  return (control.base + control.increment * game.history.length) * 1000;
}

const table: Table = {
  state: sharedState,
  load(record) {
    const next = Game.fromMoves(record.state.moves, record.state.declared);
    if (!next) return false;
    if (announced === game && next.outcome) announced = next;
    game = next;
    if (!next.outcome) closeDialog('result');
    const turned = config.humanColor !== record.color;
    config = { ...config, mode: 'online', humanColor: record.color, time: record.time };
    clock = record.time ? new Clock(record.time, record.state.clock ?? undefined) : null;
    pieces.apply(game.position());
    if (turned) look(record.color);
    // La sesión actualiza su estado al terminar de cargar.
    queueMicrotask(changed);
    return true;
  },
  move: (move, left) => play(parseLan(move), left),
  concede(reason) {
    if (game.outcome) return false;
    game[reason](opposite(config.humanColor));
    changed();
    return true;
  },
  takeBack(color) {
    const count = game.turn === color ? 2 : 1;
    if (game.outcome || game.history.length < count) return false;
    for (let i = 0; i < count; i++) {
      const move = game.undo()!;
      pieces.apply(game.position(), { from: move.to, to: move.from });
    }
    changed();
    return true;
  },
  agreeDraw() {
    game.agreeDraw();
    changed();
  },
  isOver: () => game.outcome !== null,
  refresh() {
    if (!online?.connected) clock?.stop();
    if (online?.ended) {
      forgetRecord(online.record);
      history.replaceState(null, '', location.pathname + location.search);
    }
    refresh();
  },
  notify: toast,
};

function connect(record: OnlineRecord): void {
  online = new OnlineSession(record, table, (...args) => new PeerLink(...args));
  // replaceState no dispara hashchange, que se reserva para enlaces pegados a mano.
  history.replaceState(null, '', roomHash(record.room, record.role));
}

function leaveOnline(): void {
  if (!online) return;
  forgetRecord(online.record);
  online.leave(!game.outcome && game.history.length > 0);
  online = null;
  history.replaceState(null, '', location.pathname + location.search);
}

function invite(): void {
  const url = new URL(location.href);
  url.hash = roomHash(online!.record.room, 'guest');
  void openInvite(url.href);
}

function onlineAction(): void {
  if (!online) return;
  if (online.waiting) invite();
  else if (game.outcome) online.requestRematch();
  else online.draw();
}

/** Partida online que hay que abrir según el enlace, si lo hay. */
function recordFromLink(): OnlineRecord | null {
  const link = parseHash(location.hash);
  if (!link) return null;
  return (
    (link.host ? loadRecord('host', link.room) : null) ??
    loadRecord('guest', link.room) ??
    guestRecord(link.room)
  );
}

window.addEventListener('hashchange', () => {
  if (parseHash(location.hash)) location.reload();
});
window.addEventListener('pagehide', () => {
  save();
  online?.suspend();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted && online) location.reload();
});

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
  canPlay() && game.pieceAt(square)?.color === game.turn;
const canMove = (square: Square) => isOwn(square) && game.movesFrom(square).length > 0;
const isTarget = (square: Square) =>
  selected !== null && game.movesFrom(selected).some((move) => move.to === square);

/**
 * Destino del clic. Si se ha tocado una pieza cuenta su casilla; la que tapa solo cuenta al
 * acertar en su marca, para no mover sin querer.
 */
function targetOf({ piece, board: square, centered }: Picked): Square | null {
  if (piece && isTarget(piece)) return piece;
  return square && (!piece || centered) && isTarget(square) ? square : null;
}

function ownOf(...squares: (Square | null)[]): Square | null {
  const found = squares.filter((square) => square !== null);
  return found.find(canMove) ?? found.find(isOwn) ?? null;
}

createPicker(
  canvas,
  stage.camera,
  { pieces: pieces.group, board },
  {
    click(picked) {
      const target = targetOf(picked);
      if (selected && target) {
        void tryMove(selected, target);
        return;
      }
      // Una pieza alta sin jugadas no debe tapar a la que sí puede moverse.
      const { piece, board: square } = picked;
      const own = selected !== null && piece === selected ? piece : ownOf(piece, square);
      selected = own === selected ? null : own;
      refresh();
    },
    hover(picked) {
      const useful = targetOf(picked) ?? ownOf(picked.piece, picked.board);
      canvas.style.cursor = useful ? 'pointer' : 'grab';
    },
  },
);

setInterval(() => {
  if (!clock) return;
  panel.updateClocks(clock.snapshot());
  const loser = clock.flagged();
  // Por internet, cada uno responde de su propio reloj.
  if (loser && !game.outcome && (!online || loser === config.humanColor)) {
    engine.stop();
    game.flag(loser);
    online?.sendEnd('flag');
    changed();
  }
}, 100);

// ---------------------------------------------------------------- Arranque

async function begin(): Promise<void> {
  let record = recordFromLink();
  const unfinished = record ? null : unfinishedRecord();
  if (unfinished) {
    const resume = await ask('Partida online a medias', 'Puedes volver a conectar con tu rival.', [
      { label: 'Descartar', value: false },
      { label: 'Continuar', value: true, primary: true },
    ]);
    if (resume) record = unfinished;
    else if (resume === false) forgetRecord(unfinished);
  }
  const saved = record ? null : loadMatch();
  if (record) {
    config = { ...config, mode: 'online', humanColor: record.color, time: record.time };
    game = Game.fromMoves(record.state.moves, record.state.declared) ?? new Game();
    if (game.outcome) announced = game;
    clock = record.time ? new Clock(record.time, record.state.clock ?? undefined) : null;
  } else if (saved) {
    ({ game, config } = saved);
    clock = config.time ? new Clock(config.time, saved.clock ?? undefined) : null;
  }
  pieces.apply(game.position(), undefined, false);
  look(config.mode === 'human' ? 'w' : config.humanColor, false);
  stage.start((dt) => {
    const moving = pieces.tick(dt);
    return effects.tick(dt) || moving;
  });

  if (record) {
    connect(record);
    refresh();
    if (online!.waiting) invite();
    return;
  }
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
