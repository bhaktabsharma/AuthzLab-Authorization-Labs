export default function StatCard({
  label,
  value,
  accent = "default",
}: {
  label: string;
  value: string | number;
  accent?: "default" | "brand" | "warning" | "danger";
}) {
  const accentClass =
    accent === "brand"
      ? "text-brand-600"
      : accent === "warning"
      ? "text-warning-600"
      : accent === "danger"
      ? "text-danger-600"
      : "text-slate-800";

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-card">
      <div className="text-[11px] uppercase tracking-wide text-slate-500 font-medium">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${accentClass}`}>{value}</div>
    </div>
  );
}
