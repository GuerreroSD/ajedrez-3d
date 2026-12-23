import type { Quality } from '../scene/stage';
import { THEMES, type ThemeName } from '../scene/themes';
import type { Settings } from '../settings';
import { choice, el, openDialog } from './dialog';

const QUALITIES: [Quality, string][] = [
  ['high', 'Alta'],
  ['medium', 'Media'],
  ['low', 'Baja'],
];

const SOURCE = 'https://github.com/GuerreroSD/ajedrez-3d';
const LICENSES = `${import.meta.env.BASE_URL}licenses/`;

function link(text: string, href: string): HTMLElement {
  return el('a', { href, target: '_blank', rel: 'noopener' }, text);
}

/** Los cambios se aplican al momento mediante `onChange`. */
export async function openSettings(
  current: Settings,
  onChange: (settings: Settings) => void,
): Promise<void> {
  const themes = Object.keys(THEMES) as ThemeName[];
  const theme = choice(
    'theme',
    'Aspecto',
    themes.map((name) => THEMES[name].name),
    themes.indexOf(current.theme),
  );
  const quality = choice(
    'quality',
    'Calidad gráfica (bájala si va lento)',
    QUALITIES.map(([, name]) => name),
    QUALITIES.findIndex(([name]) => name === current.quality),
  );
  const sound = choice('sound', 'Sonido', ['Activado', 'Silencio'], current.sound ? 0 : 1);

  const form = el('div', {}, theme.fieldset, quality.fieldset, sound.fieldset);
  form.addEventListener('change', () =>
    onChange({
      theme: themes[theme.value()],
      quality: QUALITIES[quality.value()][0],
      sound: sound.value() === 0,
    }),
  );
  await openDialog<true>({ label: 'Ajustes', className: 'settings' }, (close) => [
    el('h2', {}, 'Ajustes'),
    form,
    el(
      'p',
      { className: 'credits' },
      'Software libre sin garantía, © 2026 Luis, con licencia ',
      link('GPL-3.0', `${LICENSES}ajedrez-3d.txt`),
      '. ',
      link('Código fuente', SOURCE),
      '. Usa ',
      link('Stockfish.js 19', 'https://github.com/nmrugg/stockfish.js'),
      ' (GPL-3.0), ',
      link('Three.js', `${LICENSES}three.txt`),
      ' (MIT), ',
      link('PeerJS', `${LICENSES}peerjs.txt`),
      ' (MIT) y ',
      link('chess.js', `${LICENSES}chess.js.txt`),
      ' (BSD-2-Clause).',
    ),
    el(
      'div',
      { className: 'dialog-buttons' },
      el('button', { className: 'primary', onclick: () => close(true) }, 'Listo'),
    ),
  ]);
}
