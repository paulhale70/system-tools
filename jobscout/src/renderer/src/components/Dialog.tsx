import { useEffect, useRef, type ReactNode } from 'react';

/** A modal built on the browser's own dialog, which handles focus and Escape. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dh">
        <h2>{title}</h2>
        <button className="small" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="db">{children}</div>
    </dialog>
  );
}
