import { useEffect, useRef } from "react";

/** Confirmação antes de apagar (06/12/2026): <dialog> nativo, foco no botão seguro (Cancelar). */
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
    <dialog ref={dialog} className="journal-confirm" aria-labelledby="journal-confirm-title" aria-describedby="journal-confirm-body" onClose={onCancel}>
      <h3 id="journal-confirm-title">{title}</h3>
      <p id="journal-confirm-body">{body}</p>
      <div className="journal-confirm__actions">
        <button ref={cancel} type="button" className="button button--secondary" onClick={() => dialog.current?.close()}>
          Cancelar
        </button>
        <button type="button" className="button journal-danger" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
