/** A labelled input with its error under it. children go on top of the input, on the right. */
export default function InputField({ label, error, children, className = "", ...props }) {
  const errorId = `${props.id || props.name}-error`;
  const id = props.id || props.name;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-200">{label}</label>
      <div className="relative">
        <input
          {...props}
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={[error && errorId, props["aria-describedby"]].filter(Boolean).join(" ") || undefined}
          className={`min-h-12 w-full rounded-xl border bg-slate-800 px-4 text-base text-white transition placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 ${error ? "border-rose-400" : "border-slate-700"} ${className}`}
        />
        {children}
      </div>
      {error && <p id={errorId} className="mt-1.5 text-sm text-rose-300">{error}</p>}
    </div>
  );
}
