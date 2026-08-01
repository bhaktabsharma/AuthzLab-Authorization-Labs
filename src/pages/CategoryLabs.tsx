import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiFetch } from "../lib/api";
import { difficultyBadgeClasses, DIFFICULTY_LABEL } from "../lib/difficulty";
import type { LabSummary } from "../types/lab";

export default function CategoryLabs() {
  const { slug } = useParams<{ slug: string }>();
  const [labs, setLabs] = useState<LabSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiFetch<LabSummary[]>(`/labs?category=${encodeURIComponent(slug)}`).then((data) => {
      setLabs(data);
      setLoading(false);
    });
  }, [slug]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-6 h-14 flex items-center">
          <Link to="/" className="text-sm text-slate-500 hover:text-slate-800">
            &larr; Dashboard
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8">
        <h1 className="text-xl font-semibold text-slate-800 capitalize">{slug?.replace(/-/g, " ")}</h1>

        {loading ? (
          <p className="mt-6 text-sm text-slate-500">Loading…</p>
        ) : labs.length === 0 ? (
          <p className="mt-6 text-sm text-slate-500">
            No practice scenarios are available in this category yet — check back after the next update.
          </p>
        ) : (
          <div className="mt-6 flex flex-col gap-3">
            {labs.map((lab) => (
              <Link
                key={lab.id}
                to={`/lab/${lab.id}`}
                className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-card hover:border-brand-500/40 transition-colors flex items-center justify-between"
              >
                <div>
                  <div className="font-medium text-sm text-slate-800">{lab.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{lab.description}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0 ml-4">
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium ${difficultyBadgeClasses(
                      lab.difficulty
                    )}`}
                  >
                    {DIFFICULTY_LABEL[lab.difficulty]}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                      lab.status === "completed"
                        ? "text-success-700 bg-success-50 border-success-500/20"
                        : "text-slate-500 bg-slate-50 border-slate-200"
                    }`}
                  >
                    {lab.status === "completed" ? "Completed" : lab.status === "in_progress" ? "In progress" : "Not started"}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
