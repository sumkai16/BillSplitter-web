import { useMemo } from "react";
import { motion } from "framer-motion";
import { CATEGORIES } from "../../lib/categories";
import { formatMoney } from "../../lib/format";

export default function CategoryChart({ expenses, totalExpenses }) {
  const categoryStats = useMemo(() => {
    if (totalExpenses === 0) return [];
    
    const sums = {};
    expenses.forEach(e => {
        const cat = e.category || 'other';
        sums[cat] = (sums[cat] || 0) + Number(e.amount);
    });

    const stats = Object.entries(sums).map(([cat, amount]) => {
        return {
            id: cat,
            ...CATEGORIES[cat],
            amount,
            percentage: (amount / totalExpenses) * 100
        };
    }).sort((a, b) => b.amount - a.amount);

    return stats;
  }, [expenses, totalExpenses]);

  if (categoryStats.length === 0) return null;
  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="rounded-2xl border border-slate-800/70 bg-slate-900/60 p-5"
    >
      <h2 className="mb-6 text-sm font-semibold text-white">Spending by category</h2>
      
      <div className="flex items-center justify-center mb-8 mt-2">
        <div className="relative w-44 h-44 drop-shadow-2xl">
          <svg viewBox="0 0 36 36" className="w-full h-full transform -rotate-90 overflow-visible">
            <circle cx="18" cy="18" r="15.91549430918954" fill="transparent" stroke="#1e293b" strokeWidth="4.5" />
            {(() => {
                let offset = 0;
                return categoryStats.map((stat, i) => {
                    // Ensure tiny gaps unless it strictly covers 100%
                    const dashArrayLength = categoryStats.length > 1 ? Math.max(0, stat.percentage - 2) : stat.percentage;
                    const dashArray = `${dashArrayLength} ${100 - dashArrayLength}`;
                    const dashOffset = -offset;
                    offset += stat.percentage;
                    
                    return (
                        <motion.circle
                            key={stat.id}
                            cx="18"
                            cy="18"
                            r="15.91549430918954"
                            fill="transparent"
                            stroke={stat.color}
                            strokeWidth="4.5"
                            strokeLinecap="butt"
                            initial={{ strokeDasharray: `0 100`, strokeDashoffset: dashOffset }}
                            animate={{ strokeDasharray: dashArray, strokeDashoffset: dashOffset }}
                            transition={{ duration: 1.2, delay: i * 0.15, ease: "easeOut" }}
                        />
                    );
                });
            })()}
          </svg>
          {/* Center Text */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[10px] text-slate-400 uppercase tracking-[0.2em] mb-0.5">Total</span>
            <span className="text-sm font-bold text-white tracking-tight">{formatMoney(totalExpenses)}</span>
          </div>
        </div>
      </div>

      {/* Legend List */}
      <div className="space-y-3.5 pt-2">
        {categoryStats.map((stat) => (
            <div key={stat.id} className="flex items-center justify-between text-sm group">
                <div className="flex items-center gap-3">
                    <span className="w-2.5 h-2.5 rounded-full shadow-sm ring-2 ring-slate-900/50" style={{ backgroundColor: stat.color }} />
                    <span className="text-slate-300 font-medium group-hover:text-white transition">
                      {stat.icon} {stat.label}
                    </span>
                </div>
                <div className="flex items-center gap-3">
                    <span className="font-semibold text-white">{formatMoney(stat.amount)}</span>
                    <span className="text-[11px] font-bold text-slate-400 w-8 text-right bg-slate-800/50 px-1 py-0.5 rounded-md">
                      {stat.percentage.toFixed(0)}%
                    </span>
                </div>
            </div>
        ))}
      </div>
    </motion.div>
  );
}
