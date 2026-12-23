import type { Quality } from '../scene/stage';
import { THEMES, type ThemeName } from '../scene/themes';
import type { Settings } from '../settings';
import { choice, el, openDialog } from './dialog';

const QUALITIES: [Quality, string][] = [
  ['high', 'Alta'],
  ['medium', 'Media'],
  ['low', 'Baja'],
];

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
      'div',
      { className: 'dialog-buttons' },
      el('button', { className: 'primary', onclick: () => close(true) }, 'Listo'),
    ),
  ]);
}
