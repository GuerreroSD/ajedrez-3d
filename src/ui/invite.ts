import { el, openDialog, toast } from './dialog';

/** Muestra el enlace para el rival. Se cierra sola cuando entra. */
export async function openInvite(url: string): Promise<void> {
  const input = el('input', { type: 'text', readOnly: true, value: url, className: 'link' });
  input.setAttribute('aria-label', 'Enlace de la partida');
  input.addEventListener('focus', () => input.select());
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('Enlace copiado.');
    } catch {
      input.select();
      toast('Copia el enlace seleccionado.');
    }
  };
  const share = () => {
    navigator.share({ title: 'Ajedrez 3D', text: '¿Una partida de ajedrez?', url }).catch(() => {});
  };
  await openDialog<true>({ className: 'invite', label: 'Invitar a tu rival' }, (close) => [
    el('h2', {}, 'Invita a tu rival'),
    el('p', {}, 'Envíale este enlace y deja esta página abierta. Empezaréis en cuanto entre.'),
    input,
    el(
      'p',
      { className: 'credits' },
      'La conexión es directa entre los dos navegadores: compártelo solo con quien quieras jugar.',
    ),
    el(
      'div',
      { className: 'dialog-buttons' },
      el('button', { onclick: () => close(true) }, 'Cerrar'),
      ...('share' in navigator ? [el('button', { onclick: share }, 'Compartir')] : []),
      el('button', { className: 'primary', onclick: () => void copy() }, 'Copiar enlace'),
    ),
  ]);
}
