import { AnimatePresence } from 'framer-motion';
import { Check } from 'lucide-react';
import ModalShell from './ModalShell';

//  Upgrade Modal 
// Shown when a standard user hits a plan limit, or asks about Premium.
// limitType: 'bills' | 'members' | 'none'

const LIMIT_COPY = {
    bills: {
        title: "You've reached your bill limit",
        description: "Standard accounts can create up to 5 bills per month. Premium will remove this limit.",
    },
    members: {
        title: "You've reached your member limit",
        description: "Standard accounts can have up to 15 members per bill (including you). Premium will remove this limit.",
    },
    none: {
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
                <ModalShell label={copy.title} onClose={onClose}>
                    <h2 className="text-xl font-semibold text-white">{copy.title}</h2>
                    <p className="mt-2 leading-relaxed text-slate-300">{copy.description}</p>

                    <h3 className="mt-6 text-sm font-semibold text-white">Premium will include</h3>
                    <ul className="mt-3 space-y-2.5">
                        {PREMIUM_FEATURES.map((feature) => (
                            <li key={feature} className="flex items-center gap-3 text-slate-200">
                                <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-400" />
                                {feature}
                            </li>
                        ))}
                    </ul>

                    <p className="mt-6 text-amber-200">Premium isn't available yet.</p>
                    <button
                        onClick={onClose}
                        className="mt-4 min-h-12 w-full rounded-xl bg-slate-700 font-semibold text-white transition hover:bg-slate-600"
                    >
                        Got it
                    </button>
                </ModalShell>
            )}
        </AnimatePresence>
    );
}