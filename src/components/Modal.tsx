"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Pop-up windows built on the browser's <dialog>: focus is trapped inside,
 * Escape closes it, and the CSS in globals.css animates it in and out.
 */

const CloseContext = createContext<() => void>(() => {});
/** Inside a modal: call this to close it (e.g. Cancel, or after saving). */
export const useModalClose = () => useContext(CloseContext);
/** True when the component is rendered inside a modal. */
const InModal = createContext(false);
export const useInModal = () => useContext(InModal);

function Dialog({ title, onClosed, children, width = 560 }: { title: string; onClosed: () => void; children: ReactNode; width?: number }) {
  const ref = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const close = useCallback(() => {
    const d = ref.current;
    if (!d || closing.current) return;
    closing.current = true;
    d.classList.add("closing");
    setTimeout(() => {
      d.close();
      onClosed();
    }, 150);
  }, [onClosed]);

  return (
    <dialog
      ref={ref}
      className="crm-modal"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault(); // Escape: animate out instead of vanishing
        close();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) close(); // click on the dark background
      }}
    >
      <div className="flex max-h-[calc(100dvh-48px)] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" style={{ width: `min(${width}px, calc(100vw - 32px))` }}>
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={close} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-lg text-xl text-gray-500 hover:bg-gray-100">
            ×
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">
          <CloseContext.Provider value={close}>
            <InModal.Provider value={true}>{children}</InModal.Provider>
          </CloseContext.Provider>
        </div>
      </div>
    </dialog>
  );
}

/** A pop-up you open and close yourself: render it while open, `onClose` runs after it has animated out. */
export function Modal({ title, onClose, children, width }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  return (
    <Dialog title={title} width={width} onClosed={onClose}>
      {children}
    </Dialog>
  );
}

/** A button that opens a pop-up window with `children` inside. */
export function ModalButton({ label, title, className, children, width }: { label: ReactNode; title: string; className?: string; children: ReactNode; width?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open && (
        <Dialog title={title} width={width} onClosed={() => setOpen(false)}>
          {children}
        </Dialog>
      )}
    </>
  );
}

/** A pop-up window that is its own URL (e.g. /leads/new opened from a list). Closing goes back. */
export function RouteModal({ title, children, width }: { title: string; children: ReactNode; width?: number }) {
  const router = useRouter();
  return (
    <Dialog title={title} width={width} onClosed={() => router.back()}>
      {children}
    </Dialog>
  );
}
