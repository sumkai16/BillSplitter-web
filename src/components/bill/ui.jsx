// Small pieces shared by the tabs and pop-ups of a bill.
import { Plus, X } from "lucide-react";

export function Spinner() {
  return (
    <div className="min-h-screen bg-page flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export function ModalHeader({ title, onClose, children }) {
  return (
    <div className="flex items-center justify-between mb-5">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <div className="flex items-center gap-2">
        {children}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="w-11 h-11 flex items-center justify-center rounded-lg hover:bg-slate-800 transition text-slate-400"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function SegmentedControl({ options, value, onChange }) {
  return (
    <div className="flex bg-slate-800 rounded-xl p-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
          className={`min-h-11 flex-1 px-2 py-2 rounded-lg text-sm font-semibold transition-colors ${value === opt.value
            ? "bg-slate-600 text-white"
            : "text-slate-300 hover:text-white"
            }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function AddButton({ onClick, icon: Icon = Plus, label, disabled = false, title }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-600 font-semibold text-white transition hover:border-slate-400 hover:bg-slate-900 disabled:opacity-50"
    >
      <Icon aria-hidden="true" className="h-4 w-4" />
      {label}
    </button>
  );
}

/** The look of every input. Text under 16px makes iPhones zoom in, so it is larger on phones. */
export const INPUT =
  "min-h-11 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500/50 text-base sm:text-sm";

/** A small label above an input or select. */
export function Field({ label, children }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm text-slate-300">{label}</span>
      {children}
    </label>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  type = "text",
  className = "",
  ...rest
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className={`w-full ${INPUT} ${className}`}
      {...rest}
    />
  );
}

export function AmountInput({ value, onChange, placeholder = "0.00", label = "Amount" }) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-medium">
        ₱
      </span>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step="any"
        aria-label={label}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`w-full ${INPUT} pl-7!`}
      />
    </div>
  );
}
