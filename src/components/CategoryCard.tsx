import type { CategoryWithProgress } from "../types/lab";

export default function CategoryCard({ category }: { category: CategoryWithProgress }) {
  const { number, title, description, plannedCount, registeredCount, completedCount } = category;
  const progressPct = registeredCount === 0 ? 0 : Math.round((completedCount / registeredCount) * 100);
  const isLive = registeredCount > 0;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-col gap-2 shadow-card hover:border-brand-500/40 transition-colors h-full">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11px] text-slate-400 font-medium">
            {String(number).padStart(2, "0")}
          </div>
          <h3 className="font-semibold text-sm mt-0.5 text-slate-800">{title}</h3>
        </div>
        <span
          className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium ${
            isLive
              ? "text-success-700 bg-success-50 border-success-500/20"
              : "text-slate-400 bg-slate-50 border-slate-200"
          }`}
        >
          {isLive ? "Available" : "Coming soon"}
        </span>
      </div>

      <p className="text-xs text-slate-500 leading-relaxed">{description}</p>

      <div className="mt-auto pt-2">
        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-brand-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
          <span>
            {completedCount}/{registeredCount} completed
          </span>
          <span>{plannedCount} planned</span>
        </div>
      </div>
    </div>
  );
}
