import { useState } from 'react';

interface DeleteButtonProps {
  question: string;
  disabled: boolean;
  onDelete: () => void;
}

/** Pide confirmación en el mismo lugar antes de eliminar. */
export function DeleteButton({ question, disabled, onDelete }: DeleteButtonProps) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className="danger-text" disabled={disabled} onClick={() => setConfirming(true)}>
        Eliminar
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label={question}>
      <span>{question}</span>
      <button type="button" className="danger" disabled={disabled} onClick={onDelete} autoFocus>
        Sí, eliminar
      </button>
      <button type="button" disabled={disabled} onClick={() => setConfirming(false)}>
        No
      </button>
    </div>
  );
}
