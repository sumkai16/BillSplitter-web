import { Toaster } from "react-hot-toast";
import PageNavbar, { BrandLogo, NavbarLink } from "./PageNavbar";
import { TOAST_STYLE } from "../lib/toast";

/** The page around signing in, signing up, passwords and joining a bill. */
export default function AuthShell({ title, subtitle, link, children }) {
  return (
    <div className="min-h-screen bg-page text-white">
      <Toaster position="top-center" toastOptions={TOAST_STYLE} />
      <PageNavbar
        left={<BrandLogo to="/landing" />}
        right={
          <>
            <NavbarLink to="/landing" tone="subtle">Home</NavbarLink>
            <NavbarLink to={link.to} tone="subtle">{link.label}</NavbarLink>
          </>
        }
      />
      <main className="mx-auto w-full max-w-md px-4 pb-12 pt-8 sm:pt-14">
        <div className="sm:rounded-2xl sm:border sm:border-slate-800 sm:bg-slate-900 sm:p-8">
          {title && (
            <div className="mb-7">
              <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
              {subtitle && <p className="mt-2 text-slate-300">{subtitle}</p>}
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
