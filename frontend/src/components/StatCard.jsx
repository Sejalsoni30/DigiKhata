export default function StatCard({ label, value, sublabel, tone = "neutral" }) {
  const toneClasses = {
    neutral: "border-stone-200 bg-white text-stone-900",
    emerald: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
    amber: "border-amber-200 bg-amber-50/80 text-amber-950",
    rose: "border-rose-200 bg-rose-50/80 text-rose-950",
  };

  return (
    <div className={`rounded-2xl border p-3.5 shadow-sm ${toneClasses[tone] || toneClasses.neutral}`}>
      <div className="text-[11px] font-medium uppercase tracking-wide opacity-70">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{value}</div>
      {sublabel && <div className="mt-0.5 text-xs opacity-75">{sublabel}</div>}
    </div>
  );
}
