import type { ConfirmOptions } from './confirm';

export type { ConfirmOptions } from './confirm';

/** React Native's Alert has no buttons on the web: use the browser dialog. */
export function confirmAction(o: ConfirmOptions): void {
  if (globalThis.confirm?.(`${o.title}\n\n${o.message}`)) o.onConfirm();
}
