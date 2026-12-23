import type { Quality } from './scene/stage';
import { THEMES, type ThemeName } from './scene/themes';

export interface Settings {
  theme: ThemeName;
  quality: Quality;
  sound: boolean;
}

const KEY = 'ajedrez3d.ajustes.v2';

export function loadSettings(software: boolean): Settings {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const settings: Settings = { theme: 'wood', quality: 'high', sound: true };
  if (touch) settings.quality = 'medium';
  if (software) settings.quality = 'low';
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    if (saved.theme && saved.theme in THEMES) settings.theme = saved.theme;
    if (saved.quality && ['low', 'medium', 'high'].includes(saved.quality)) {
      settings.quality = saved.quality;
    }
    if (typeof saved.sound === 'boolean') settings.sound = saved.sound;
  } catch {
    // Ajustes dañados o sin almacenamiento: valen los predeterminados.
  }
  return settings;
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Se aplican igualmente durante esta visita.
  }
}
