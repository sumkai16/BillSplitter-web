import { AnimatePresence } from 'framer-motion';
import { X, Zap, Check } from 'lucide-react';
import ModalShell from './ModalShell';

//  Upgrade Modal 
// Shown when a standard user hits a plan limit, or asks about Premium.
// limitType: 'bills' | 'members' | 'none'

const LIMIT_COPY = {
    bills: {
        icon: '📋',
        title: "You've reached your bill limit",
        description: "Standard accounts can create up to 5 bills per month. Premium will remove this limit.",
    },
    members: {
        icon: '👥',
        title: "You've reached your member limit",
        description: "Standard accounts can have up to 15 members per bill (including you). Premium will remove this limit.",
    },
    none: {
        icon: '⚡',
        title: 'Splitify Premium',
        description: "Your Standard plan covers 5 bills per month and 15 members per bill. Premium will remove both limits.",
    },
};

const PREMIUM_FEATURES = [
    'Unlimited bills per month',
    'Unlimited members per bill',
    'Priority support',
    'Advanced expense analytics',
];

export default function UpgradeModal({ open, onClose, limitType = 'bills' }) {
    const copy = LIMIT_COPY[limitType] || LIMIT_COPY.bills;

    return (
        <AnimatePresence>
            {open && (
                <ModalShell label={copy.title} onClose={onClose} className="">
                        {/* Header */}
                        <div className="relative bg-gradient-to-br from-amber-950/60 to-slate-900 border-b border-slate-800 p-6">
                            <button
                                onClick={onClose}
                                aria-label="Close"
                                className="absolute top-3 right-3 w-10 h-10 flex items-center justify-center rounded-lg hover:bg-slate-800 transition text-slate-400"
                            >
                                <X className="w-4 h-4" />
                            </button>
                            <div className="text-3xl mb-3">{copy.icon}</div>
                            <h2 className="font-bold text-white text-lg leading-snug">{copy.title}</h2>
                            <p className="text-slate-400 text-sm mt-2 leading-relaxed">{copy.description}</p>
                        </div>

                        {/* Premium features */}
                        <div className="p-6">
                            <div className="flex items-center gap-2 mb-4">
                                <Zap className="w-4 h-4 text-amber-400" />
                                <p className="text-sm font-semibold text-white">Premium will include</p>
                            </div>

                            <div className="space-y-2 mb-6">
                                {PREMIUM_FEATURES.map((feature, i) => (
                                    <div key={i} className="flex items-center gap-3">
                                        <div className="w-5 h-5 rounded-full bg-emerald-950 flex items-center justify-center flex-shrink-0">
                                            <Check className="w-3 h-3 text-emerald-400" />
                                        </div>
                                        <span className="text-sm text-slate-300">{feature}</span>
                                    </div>
                                ))}
                            </div>

                            <p className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-center text-sm text-amber-200">
                                Premium isn't available yet.
                            </p>

                            <button
                                onClick={onClose}
                                className="mt-3 w-full rounded-xl bg-slate-800 py-3 text-sm font-semibold text-white transition hover:bg-slate-700"
                            >
                                Got it
                            </button>
                        </div>
                </ModalShell>
            )}
        </AnimatePresence>
    );
}