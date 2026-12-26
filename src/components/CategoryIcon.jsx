/** A category's icon in its own colour. The name is always written next to it or in the title. */
export default function CategoryIcon({ category, className = "h-10 w-10" }) {
  const Icon = category.icon;
  return (
    <span title={category.label} className={`flex shrink-0 items-center justify-center rounded-xl bg-slate-800 ${className}`}>
      <Icon aria-hidden="true" className="h-1/2 w-1/2" style={{ color: category.color }} />
    </span>
  );
}
