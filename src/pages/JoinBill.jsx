import { useEffect, useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import toast from "react-hot-toast";
import AuthShell from "../components/AuthShell";
import SubmitButton from "../components/SubmitButton";
import { useAuth } from "../context/AuthContext";
import { getGuestToken, saveGuestSession } from "../lib/guestSession";
import { withInvite } from "../lib/invite";
import { personName, splitName, userMessage } from "../lib/people";
import { supabase } from "../lib/supabase";

const INPUT = "w-full px-4 py-3 rounded-xl border border-slate-700 bg-slate-800 text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-base transition";
const TEXT_LINK = "inline-flex min-h-11 items-center px-2 text-sm font-semibold text-emerald-400 transition hover:text-emerald-300";

function PageShell({ code, ...props }) {
    return <AuthShell link={{ to: withInvite("/login", code), label: "Sign In" }} {...props} />;
}

/** Without a link: ask for the code first. */
function CodeForm({ initialCode, error, onSubmit }) {
    const [code, setCode] = useState(initialCode);
    const handleSubmit = (e) => {
        e.preventDefault();
        if (!code.trim()) return toast.error('Please enter an invite code');
        onSubmit(code.trim());
    };
    return (
        <form onSubmit={handleSubmit}>
            <h1 className="text-3xl font-bold tracking-tight">Join a Bill</h1>
            <label htmlFor="invite-code" className="mt-6 mb-2 block text-sm text-slate-300">Invite code from your friend</label>
            <input
                id="invite-code"
                type="text"
                autoComplete="off"
                placeholder="Enter invite code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className={`${INPUT} font-mono tracking-widest uppercase placeholder:font-sans placeholder:tracking-normal placeholder:normal-case`}
                maxLength={8}
            />
            {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
            <div className="mt-4"><SubmitButton>Continue</SubmitButton></div>
        </form>
    );
}

/** For guests who gave an email in the past and lost their session. */
function EmailForm({ code, onJoined, onBack }) {
    const [email, setEmail] = useState('');
    const [problem, setProblem] = useState(null); // 'registered' or 'unknown'
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setProblem(null);
        setLoading(true);
        const { data, error } = await supabase.rpc('join_as_guest', { p_code: code, p_email: email });
        setLoading(false);
        if (error) return toast.error(userMessage(error));
        if (data.status === 'joined') return onJoined(data);
        setProblem(data.status === 'registered' ? 'registered' : 'unknown');
    };

    return (
        <form onSubmit={handleSubmit} noValidate>
            <label htmlFor="guest-email" className="mb-2 block text-sm text-slate-300">The email you joined with</label>
            <input
                id="guest-email"
                type="email"
                autoComplete="email"
                autoFocus
                placeholder="Enter your email"
                value={email}
                onChange={(e) => {
                    setEmail(e.target.value);
                    setProblem(null);
                }}
                className={INPUT}
            />
            {problem === 'unknown' && (
                <p role="alert" className="mt-2 text-sm text-amber-300">
                    That email isn't on this bill. Go back and join with your name.
                </p>
            )}
            {problem === 'registered' && (
                <p role="alert" className="mt-2 text-sm text-amber-300">
                    This email has a Splitify account.{" "}
                    <Link to={withInvite('/login', code)} className="font-semibold underline underline-offset-4">Sign in to join</Link>
                </p>
            )}
            <div className="mt-4"><SubmitButton busy={loading} busyLabel="Checking...">Continue</SubmitButton></div>
            <button type="button" onClick={onBack} className={`${TEXT_LINK} -ml-2 mt-3`}>Back</button>
        </form>
    );
}

export default function JoinBill() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const userId = user?.id;
    const [params, setParams] = useSearchParams();
    const code = (params.get('code') || '').trim().toUpperCase();

    // What the server said about a code: { code, invite } or { code, error }
    const [lookup, setLookup] = useState({});
    const [attempt, setAttempt] = useState(0); // goes up to look the same code up again
    const [name, setName] = useState('');
    const [byEmail, setByEmail] = useState(false);
    const [joining, setJoining] = useState(false);

    useEffect(() => {
        if (!code) return;
        let cancelled = false;
        const check = async () => {
            const { data: invite, error } = await supabase.rpc('check_invite', { p_code: code });
            if (cancelled) return;
            if (error) return setLookup({ code, error: userMessage(error) });

            // People already on the bill go straight in. Others cannot read its row.
            let isMember = Boolean(getGuestToken(invite.id));
            if (!isMember && userId) {
                const { data } = await supabase.from('bills').select('id').eq('id', invite.id).maybeSingle();
                isMember = Boolean(data);
            }
            if (cancelled) return;
            if (isMember) navigate(`/bills/${invite.id}`, { replace: true });
            else setLookup({ code, invite });
        };
        check();
        return () => {
            cancelled = true;
        };
    }, [code, attempt, userId, navigate]);

    const openAsGuest = (session) => {
        saveGuestSession({ billId: session.bill_id, token: session.token, expiresAt: session.expires_at });
        toast.success("You're in!");
        navigate(`/bills/${session.bill_id}`, { replace: true });
    };

    const join = async (request, onJoined) => {
        if (joining) return;
        setJoining(true);
        const { data, error } = await request;
        setJoining(false);
        if (error) {
            toast.error(userMessage(error));
            setAttempt((n) => n + 1); // someone else may have taken a name in the meantime
            return;
        }
        onJoined(data);
    };

    const joinWithAccount = (e) => {
        e.preventDefault();
        join(supabase.rpc('join_bill', { p_code: code }), (billId) => navigate(`/bills/${billId}`, { replace: true }));
    };

    const joinWithName = (e) => {
        e.preventDefault();
        if (!name.trim()) return toast.error('Please enter your name');
        const { firstName, lastName } = splitName(name);
        join(supabase.rpc('join_by_name', { p_code: code, p_first_name: firstName, p_last_name: lastName }), openAsGuest);
    };

    const joinAs = (guest) =>
        join(supabase.rpc('join_by_name', { p_code: code, p_guest: guest.id }), openAsGuest);

    const { invite, error } = lookup.code === code ? lookup : {};

    if (!code || error) {
        return (
            <PageShell code={code}>
                <CodeForm
                    key={code}
                    initialCode={code}
                    error={error}
                    onSubmit={(typed) => {
                        setLookup({});
                        setAttempt((n) => n + 1);
                        setParams({ code: typed });
                    }}
                />
            </PageShell>
        );
    }

    if (!invite) {
        return (
            <PageShell code={code}>
                <p role="status" className="py-10 text-center text-sm text-slate-400">Opening the invite...</p>
            </PageShell>
        );
    }

    return (
        <PageShell code={code}>
            <div className="mb-6">
                <p className="text-sm text-slate-400">You're invited to</p>
                <h1 className="mt-1 text-3xl font-bold tracking-tight [overflow-wrap:anywhere]">{invite.name}</h1>
            </div>

            {user ? (
                <form onSubmit={joinWithAccount}>
                    <SubmitButton busy={joining} busyLabel="Joining...">Join</SubmitButton>
                </form>
            ) : byEmail ? (
                <EmailForm code={code} onJoined={openAsGuest} onBack={() => setByEmail(false)} />
            ) : (
                <>
                    {invite.guests.length > 0 && (
                        <section aria-labelledby="known-guests" className="mb-6 border-b border-slate-800 pb-6">
                            <h2 id="known-guests" className="mb-3 text-sm text-slate-300">Are you one of these?</h2>
                            <div className="flex flex-wrap gap-2">
                                {invite.guests.map((guest) => (
                                    <button
                                        key={guest.id}
                                        type="button"
                                        onClick={() => joinAs(guest)}
                                        disabled={joining}
                                        className="min-h-11 max-w-full rounded-xl border border-slate-600 px-4 py-2 text-sm font-semibold text-white transition [overflow-wrap:anywhere] hover:border-emerald-500/60 hover:bg-emerald-500/10 disabled:opacity-60"
                                    >
                                        I'm {personName({ guests: guest })}
                                    </button>
                                ))}
                            </div>
                        </section>
                    )}
                    <form onSubmit={joinWithName}>
                        <label htmlFor="your-name" className="mb-2 block text-sm text-slate-300">Your name</label>
                        <input
                            id="your-name"
                            type="text"
                            autoComplete="name"
                            maxLength={100}
                            placeholder="e.g. Ana Cruz"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            className={INPUT}
                        />
                        <div className="mt-4"><SubmitButton busy={joining} busyLabel="Joining...">Join</SubmitButton></div>
                    </form>

                    <div className="mt-5 flex flex-col items-start">
                        <p className="-ml-2 flex flex-wrap items-center text-sm text-slate-400">
                            <Link to={withInvite('/login', code)} className={TEXT_LINK}>Sign in</Link>
                            or
                            <Link to={withInvite('/register', code)} className={TEXT_LINK}>create an account</Link>
                        </p>
                        <button type="button" onClick={() => setByEmail(true)} className="min-h-11 text-sm text-slate-300 underline underline-offset-4 transition hover:text-white">
                            Joined before with an email?
                        </button>
                    </div>
                </>
            )}
        </PageShell>
    );
}
