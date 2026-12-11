import { useEffect, useId, useRef } from "react";

import "./confirm-dialog.css";

/** Confirmação antes de uma ação que não se desfaz (apagar no Diário, desvincular a conta Riot):
 * <dialog> nativo, foco no botão seguro (Cancelar). */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      node.showModal();
      cancel.current?.focus();
    } else if (!open && node.open) {
      node.close();
    }
  }, [open]);
  return (
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`} onClose={onCancel}>
      <h3 id={`${id}-title`}>{title}</h3>
      <p id={`${id}-body`}>{body}</p>
      <div className="confirm-dialog__actions">
        <button ref={cancel} type="button" className="button button--secondary" onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
        <button type="button" className="button confirm-dialog__danger" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
