import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

// Open dialogs, oldest first, so that Escape and Tab only affect the one on top.
const openDialogs = [];

/** Backdrop and panel for every pop-up: Escape closes it, focus stays inside, long content scrolls. */
export default function ModalShell({ label, onClose, children, className = "p-5 sm:p-6" }) {
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const panel = panelRef.current;
    const previousFocus = document.activeElement;
    openDialogs.push(panel);
    if (!panel.contains(previousFocus)) panel.focus();

    const handleKeyDown = (event) => {
      if (openDialogs.at(-1) !== panel) return;
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...panel.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) return;
      const active = document.activeElement;
      const outside = !panel.contains(active) || active === panel;
      if (event.shiftKey && (outside || active === items[0])) {
        event.preventDefault();
        items.at(-1).focus();
      } else if (!event.shiftKey && (!panel.contains(active) || active === items.at(-1))) {
        event.preventDefault();
        items[0].focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      openDialogs.splice(openDialogs.indexOf(panel), 1);
      previousFocus?.focus?.();
    };
  }, []);

  // In the body, because a fixed box inside an animated parent is placed wrongly.
  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 40 }}
        transition={{ type: "spring", damping: 25, stiffness: 300 }}
        className={`max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-slate-700/60 bg-slate-900 text-white outline-none ${className}`}
      >
        {children}
      </motion.div>
    </motion.div>,
    document.body,
  );
}
