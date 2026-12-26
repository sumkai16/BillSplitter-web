// Small pieces shared by the tabs and pop-ups of a bill.
import { Plus, X } from "lucide-react";

export function Spinner() {
  return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="w-6 h-6 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export function ModalHeader({ title, onClose, children }) {
  return (
    <div className="flex items-center justify-between mb-5">
      <h2 className="font-semibold text-white">{title}</h2>
      <div className="flex items-center gap-2">
        {children}
        <button
          onClick={onClose}
          aria-label="Close"
          className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-slate-800 transition text-slate-400"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function SegmentedControl({ options, value, onChange }) {
  return (
    <div className="flex bg-slate-800/60 rounded-xl p-1 border border-slate-700/40">
      {options.map((opt) => (
        <button
          key={opt.value}
          onClick={() => onChange(opt.value)}
          className={`flex-1 px-4 py-2 rounded-lg text-xs font-bold transition-all duration-300 ${value === opt.value
            ? "bg-slate-800 text-white shadow-lg"
            : "text-slate-400 hover:text-slate-300 hover:bg-slate-800/20"
            }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function DashedAddButton({ onClick, icon: Icon, label, disabled = false, title }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`group flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed py-4.5 text-sm font-bold transition-all duration-300 ${
        disabled
          ? "border-slate-800/60 bg-slate-950/20 text-slate-400 cursor-not-allowed opacity-70"
          : "border-slate-800 bg-slate-950/30 text-slate-400 hover:border-emerald-500/40 hover:bg-emerald-500/5 hover:text-emerald-400"
      }`}
    >
      <div
        className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
          disabled
            ? "bg-slate-900/50 text-slate-400"
            : "bg-slate-900 group-hover:bg-emerald-500 group-hover:text-emerald-950"
        }`}
      >
        {Icon ? <Icon className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
      </div>
      {label}
    </button>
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
  const base =
    "w-full px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500/50 text-sm";
  return (
    <input
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className={`${base} ${className}`}
      {...rest}
    />
  );
}

export function AmountInput({ value, onChange, placeholder = "0.00" }) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-medium">
        ₱
      </span>
      <input
        type="number"
        inputMode="decimal"
        aria-label="Amount"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="w-full pl-8 pr-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500/50 text-sm"
      />
    </div>
  );
}
