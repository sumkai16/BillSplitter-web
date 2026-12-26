import { useState } from "react";
import { Link } from "react-router-dom";
import { Camera, Copy, HandCoins, ListChecks, Menu, Percent, QrCode, Share2, UserPlus, X } from "lucide-react";
import CategoryIcon from "../components/CategoryIcon";
import PageNavbar, { BrandLogo, NavbarLink } from "../components/PageNavbar";
import SplitDemo from "../components/SplitDemo";
import { useAuth } from "../context/AuthContext";
import { CATEGORIES } from "../lib/categories";
import { formatMoney } from "../lib/format";

const SECTIONS = [["#how", "How It Works"], ["#features", "Features"]];

function Navbar({ isAuthenticated }) {
    const [open, setOpen] = useState(false);

    return (
        <PageNavbar
            sticky
            left={<BrandLogo to={isAuthenticated ? "/dashboard" : "/landing"} />}
            center={
                <>
                    {SECTIONS.map(([href, label]) => (
                        <a key={href} href={href} className="inline-flex min-h-11 items-center text-sm font-medium text-slate-300 transition hover:text-white">{label}</a>
                    ))}
                </>
            }
            right={
                <>
                    <div className="hidden md:flex items-center gap-2">
                        {isAuthenticated ? (
                                <NavbarLink to="/dashboard" tone="primary">Open Dashboard</NavbarLink>
                        ) : (
                            <>
                                <NavbarLink to="/login" tone="subtle">Sign In</NavbarLink>
                                <NavbarLink to="/register" tone="primary">Get Started</NavbarLink>
                            </>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => setOpen(!open)}
                        aria-label={open ? "Close menu" : "Open menu"}
                        aria-expanded={open}
                        aria-controls="phone-menu"
                        className="flex h-11 w-11 items-center justify-center text-slate-300 md:hidden"
                    >
                        {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                    </button>
                </>
            }
        >
            {open && (
                <nav id="phone-menu" aria-label="Main" className="border-t border-slate-800 px-4 pb-5 pt-2 md:hidden">
                    {SECTIONS.map(([href, label]) => (
                        <a
                            key={href}
                            href={href}
                            onClick={() => setOpen(false)}
                            className="block rounded-xl px-3 py-3 text-base font-medium text-slate-200 hover:bg-slate-900"
                        >
                            {label}
                        </a>
                    ))}
                    <div className="mt-3 grid gap-2">
                        {isAuthenticated ? (
                            <NavbarLink to="/dashboard" tone="primary">Open Dashboard</NavbarLink>
                        ) : (
                            <>
                                <NavbarLink to="/register" tone="primary">Get Started</NavbarLink>
                                <NavbarLink to="/login">Sign In</NavbarLink>
                            </>
                        )}
                        <NavbarLink to="/join">Join a Bill</NavbarLink>
                    </div>
                </nav>
            )}
        </PageNavbar>
    );
}

function Hero({ isAuthenticated }) {
    return (
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-20 pt-12 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:pb-28 lg:pt-20">
            <div>
                <h1 className="text-5xl font-bold leading-[1.02] tracking-[-0.035em] sm:text-6xl lg:text-7xl">
                    Split the bill. Skip the math.
                </h1>
                <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-slate-300">
                    Add what you spent and tap who shared it. Splitify works out who owes who,
                    and friends can join from a link without an account.
                </p>
                <div className="mt-9 flex flex-wrap gap-3">
                    <Link
                        to={isAuthenticated ? "/dashboard" : "/register"}
                        className="inline-flex min-h-13 items-center justify-center rounded-xl max-sm:w-full bg-emerald-500 px-7 font-semibold text-slate-950 transition hover:bg-emerald-400"
                    >
                        {isAuthenticated ? "Open your bills" : "Start for free"}
                    </Link>
                    <Link
                        to="/join"
                        className="inline-flex min-h-13 items-center justify-center rounded-xl max-sm:w-full border border-slate-600 px-7 font-semibold text-white transition hover:border-slate-400 hover:bg-slate-900"
                    >
                        I have an invite code
                    </Link>
                </div>
            </div>
            <SplitDemo />
        </section>
    );
}

/** A piece of the app's own interface, as an example. */
function Sample({ children }) {
    return <div aria-hidden="true" className="mt-6 flex min-h-19 items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 px-4 text-sm">{children}</div>;
}

function HowItWorks() {
    return (
        <section id="how" className="scroll-mt-20 border-t border-slate-800 py-20 sm:py-28">
            <div className="mx-auto max-w-6xl px-4 sm:px-8">
                <h2 className="text-4xl font-bold tracking-tight sm:text-5xl">From receipt to settled</h2>
                <ol className="mt-12 grid gap-12 md:grid-cols-3 md:gap-8">
                    <li>
                        <h3 className="text-xl font-semibold">Add what was spent</h3>
                        <p className="mt-2 leading-relaxed text-slate-300">Type the name and the amount. Everyone on the bill can add their own.</p>
                        <Sample>
                            <CategoryIcon category={CATEGORIES.accommodation} />
                            <span className="min-w-0 flex-1">
                                <span className="block font-semibold text-white">Transient house</span>
                                <span className="text-slate-400">Paid by Ben</span>
                            </span>
                            <span className="font-semibold">{formatMoney(3000)}</span>
                        </Sample>
                    </li>
                    <li>
                        <h3 className="text-xl font-semibold">Send the link</h3>
                        <p className="mt-2 leading-relaxed text-slate-300">Drop it in the group chat. Friends type their name and they're in.</p>
                        <Sample>
                            <span className="min-w-0 flex-1">
                                <span className="block text-slate-400">Invite code</span>
                                <span className="font-mono font-semibold tracking-wider text-white">BAGUIO26</span>
                            </span>
                            <span className="inline-flex items-center gap-2 font-semibold text-emerald-400"><Share2 className="h-4 w-4" />Share link</span>
                        </Sample>
                    </li>
                    <li>
                        <h3 className="text-xl font-semibold">Pay each other back</h3>
                        <p className="mt-2 leading-relaxed text-slate-300">See who should pay who, and copy the number to send it to.</p>
                        <Sample>
                            <span className="min-w-0 flex-1">
                                <span className="block"><strong className="font-semibold text-white">You</strong> pay Ben <strong className="font-semibold text-rose-300">{formatMoney(600)}</strong></span>
                                <span className="text-slate-400">GCash 0917 000 0000</span>
                            </span>
                            <span className="inline-flex items-center gap-2 font-semibold text-emerald-400"><Copy className="h-4 w-4" />Copy</span>
                        </Sample>
                    </li>
                </ol>
            </div>
        </section>
    );
}

const FEATURES = [
    [ListChecks, "Split by item", "Only the people who ordered it pay for it."],
    [Percent, "Service charge, tips and discounts", "Shared in proportion to what each person had."],
    [QrCode, "GCash and Maya", "Your number or QR code, shown to people who owe you."],
    [HandCoins, "Part payments", "Pay some now. The rest stays on the bill."],
    [Camera, "Receipt photos", "Attach the receipt so nobody has to ask."],
    [UserPlus, "Same friends, next time", "Start a new bill with everyone from the last one."],
];

function Features() {
    return (
        <section id="features" className="scroll-mt-20 border-t border-slate-800 py-20 sm:py-28">
            <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-8 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
                <h2 className="text-4xl font-bold tracking-tight sm:text-5xl lg:sticky lg:top-32 lg:self-start">For the bills that aren't simple</h2>
                <dl className="divide-y divide-slate-800 border-y border-slate-800">
                    {FEATURES.map(([Icon, title, text]) => (
                        <div key={title} className="grid grid-cols-[1.5rem_1fr] items-center gap-x-5 py-5 sm:grid-cols-[1.5rem_1fr_1.2fr] sm:items-baseline">
                            <Icon aria-hidden="true" className="h-5 w-5 text-emerald-400 sm:self-start sm:mt-1" />
                            <dt className="text-lg font-semibold">{title}</dt>
                            <dd className="col-start-2 mt-1 text-slate-300 sm:col-start-3 sm:mt-0">{text}</dd>
                        </div>
                    ))}
                </dl>
            </div>
        </section>
    );
}

function Footer() {
    return (
        <footer className="border-t border-slate-800 py-10 text-sm text-slate-400">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-4 sm:px-8">
                <img src="/hlogo.webp" width="447" height="120" loading="lazy" alt="Splitify" className="-ml-[13px] h-8 w-auto" />
                <p>© {new Date().getFullYear()} Splitify</p>
            </div>
        </footer>
    );
}

export default function LandingPage() {
    const isAuthenticated = Boolean(useAuth().user);

    return (
        <div className="bg-page text-white">
            <Navbar isAuthenticated={isAuthenticated} />
            <main>
                <Hero isAuthenticated={isAuthenticated} />
                <HowItWorks />
                <Features />
            </main>
            <Footer />
        </div>
    );
}
