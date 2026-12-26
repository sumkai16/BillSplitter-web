import { useEffect, useRef, useState } from "react";
import { ChevronDown, EllipsisVertical } from "lucide-react";

/** The "More" button in a bill's header. items: [{ label, icon, onSelect, danger }] */
export default function BillMenu({ items }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    menuRef.current.querySelector("button").focus();
    const closeOutside = (event) => {
      if (!rootRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  const close = () => {
    setOpen(false);
    buttonRef.current.focus();
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape") return close();
    if (event.key === "Tab") return setOpen(false);
    const buttons = [...menuRef.current.querySelectorAll("button")];
    const now = buttons.indexOf(document.activeElement);
    const next = {
      ArrowDown: (now + 1) % buttons.length,
      ArrowUp: (now - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next].focus();
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More"
        className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/50 text-sm sm:px-3 font-semibold text-slate-300 transition hover:border-slate-600 hover:text-white"
      >
        {/* Only an icon on phones, to leave room for the bill's name */}
        <EllipsisVertical aria-hidden="true" className="h-5 w-5 sm:hidden" />
        <span className="hidden sm:inline">More</span>
        <ChevronDown aria-hidden="true" className={`hidden h-4 w-4 sm:block transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Bill options"
          onKeyDown={handleKeyDown}
          className="absolute right-0 top-full mt-2 w-48 rounded-2xl border border-slate-700 bg-slate-900 p-1.5 shadow-2xl"
        >
          {items.map(({ label, icon: Icon, onSelect, danger }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                close(); // first, so that the pop-up gives focus back to "More"
                onSelect();
              }}
              className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold transition hover:bg-slate-800 focus:bg-slate-800 focus:outline-none ${
                danger ? "text-rose-300" : "text-slate-200"
              }`}
            >
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
