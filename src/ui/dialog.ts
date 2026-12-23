/** Crea un elemento con atributos y contenido. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
}

/** Abre un diálogo modal. Se resuelve con el valor elegido, o null si se cierra sin elegir. */
export function openDialog<T>(
  options: { className?: string; label: string },
  build: (close: (value: T) => void) => (Node | string)[],
): Promise<T | null> {
  return new Promise((resolve) => {
    let result: T | null = null;
    const dialog = el('dialog', { className: options.className ?? '' });
    dialog.setAttribute('aria-label', options.label);
    dialog.append(
      ...build((value) => {
        result = value;
        dialog.close();
      }),
    );
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/** Cierra sin elegir el diálogo de esa clase, si está abierto. */
export function closeDialog(className: string): void {
  document.querySelector<HTMLDialogElement>(`dialog.${className}`)?.close();
}

/** Grupo de opciones excluyentes con aspecto de botones. */
export function choice(name: string, legend: string, options: string[], checked: number) {
  const inputs = options.map((_, i) =>
    el('input', { type: 'radio', name, value: String(i), defaultChecked: i === checked }),
  );
  const fieldset = el(
    'fieldset',
    {},
    el('legend', {}, legend),
    ...options.map((text, i) => el('label', {}, inputs[i], el('span', {}, text))),
  );
  return { fieldset, value: () => inputs.findIndex((input) => input.checked) };
}

/** Mensaje con botones; cada botón devuelve su valor. */
export function ask<T>(
  title: string,
  text: string,
  buttons: { label: string; value: T; primary?: boolean }[],
  className = '',
): Promise<T | null> {
  return openDialog<T>({ label: title, className }, (close) => [
    el('h2', {}, title),
    el('p', {}, text),
    el(
      'div',
      { className: 'dialog-buttons' },
      ...buttons.map(({ label, value, primary }) =>
        el('button', { className: primary ? 'primary' : '', onclick: () => close(value) }, label),
      ),
    ),
  ]);
}

export function toast(text: string, action?: { label: string; run(): void }): void {
  const item = el('div', { className: 'toast' }, text);
  if (action) {
    const run = () => {
      item.remove();
      action.run();
    };
    item.append(el('button', { onclick: run }, action.label));
  }
  document.querySelector('#toasts')!.replaceChildren(item);
  setTimeout(() => item.remove(), action ? 15_000 : 3000);
}
