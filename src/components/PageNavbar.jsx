import { Link } from "react-router-dom";

const TONE_STYLES = {
  default:
    "border-slate-700 text-slate-200 hover:border-slate-500 hover:bg-slate-800",
  subtle:
    "border-transparent bg-transparent text-slate-300 hover:text-white",
  primary:
    "border-transparent bg-emerald-500 text-slate-950 hover:bg-emerald-400",
};

export function BrandLogo({ to = "/", className = "" }) {
  return (
    <Link to={to} className={`flex shrink-0 items-center ${className}`}>
      {/* The picture has empty space on its left, which the margin takes away */}
      <img src="/hlogo.webp" width="447" height="120" alt="Splitify" className="-ml-[13px] h-8 w-auto max-w-none object-contain sm:-ml-[17px] sm:h-10" />
    </Link>
  );
}

export function NavbarLink({
  to,
  children,
  tone = "default",
  className = "",
  ...props
}) {
  return (
    <Link
      to={to}
      className={`relative inline-flex min-h-11 items-center justify-center rounded-xl border px-3 py-2.5 text-sm font-semibold whitespace-nowrap max-[359px]:px-2 sm:px-4 transition-colors ${TONE_STYLES[tone]} ${className}`}
      {...props}
    >
      {children}
    </Link>
  );
}

export function NavbarButton({
  children,
  tone = "default",
  className = "",
  ...props
}) {
  return (
    <button
      className={`relative inline-flex min-h-11 items-center justify-center rounded-xl border px-3 py-2.5 text-sm font-semibold whitespace-nowrap max-[359px]:px-2 sm:px-4 transition-colors ${TONE_STYLES[tone]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export default function PageNavbar({
  left,
  center,
  right,
  fixed = false,
  sticky = false,
  maxWidthClass = "max-w-6xl",
  className = "",
  innerClassName = "",
  children,
}) {
  const positionClass = fixed
    ? "fixed top-0 left-0 right-0"
    : sticky
      ? "sticky top-0"
      : "relative";

  return (
    <header
      className={`${positionClass} z-50 border-b border-slate-800 bg-page ${className}`}
    >
      <div
        className={`mx-auto flex min-h-16 ${maxWidthClass} items-center justify-between gap-3 px-4 py-3 sm:min-h-18 sm:gap-4 sm:px-8 ${innerClassName}`}
      >
        <div className="min-w-0 flex items-center gap-6">{left}</div>
        {center ? <div className="hidden min-w-0 items-center gap-6 md:flex">{center}</div> : <div className="flex-1" />} 
        <div className="flex shrink-0 items-center justify-end gap-2 sm:gap-3">{right}</div>
      </div>
      {children}
    </header>
  );
}
