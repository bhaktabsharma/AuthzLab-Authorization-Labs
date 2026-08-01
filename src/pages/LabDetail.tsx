import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiFetch } from "../lib/api";
import { difficultyBadgeClasses, DIFFICULTY_LABEL } from "../lib/difficulty";
import BusinessRecordWorkplace from "../components/BusinessRecordWorkplace";
import GraphQLConsole from "../components/GraphQLConsole";
import FlagSubmit from "../components/FlagSubmit";
import type { LabDetail as LabDetailType } from "../types/lab";

export default function LabDetail() {
  const { id } = useParams<{ id: string }>();
  const [lab, setLab] = useState<LabDetailType | null>(null);
  const [justSolved, setJustSolved] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    if (!id) return;
    apiFetch<LabDetailType>(`/labs/${id}`).then(setLab);
  }, [id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function revealHint() {
    if (!id) return;
    setBusy(true);
    try {
      await apiFetch(`/labs/${id}/hint`, { method: "POST" });
      refresh();
    } finally {
      setBusy(false);
    }
  }

  async function resetLab() {
    if (!id) return;
    setBusy(true);
    try {
      await apiFetch(`/labs/${id}/reset`, { method: "POST" });
      setJustSolved(null);
      refresh();
    } finally {
      setBusy(false);
    }
  }

  function handleResult(body: unknown) {
    const b = body as { lab?: { solved?: boolean; flag?: string } };
    if (b?.lab?.solved) {
      if (b.lab.flag) setJustSolved(b.lab.flag);
      refresh();
    }
  }

  if (!lab) {
    return (
      <div className="min-h-screen bg-slate-50 px-6 py-10">
        <p className="text-sm text-slate-500">Loading…</p>
      </div>
    );
  }

  const solved = lab.status === "completed";
  const isGraphQL = lab.categorySlug === "graphql-authz";

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link to={`/category/${lab.categorySlug}`} className="text-sm text-slate-500 hover:text-slate-800">
            &larr; {lab.categorySlug.replace(/-/g, " ")}
          </Link>
          <button onClick={resetLab} disabled={busy} className="text-xs text-slate-400 hover:text-slate-600">
            Reset scenario
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-xl font-semibold text-slate-800">{lab.title}</h1>
          <span className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium ${difficultyBadgeClasses(lab.difficulty)}`}>
            {DIFFICULTY_LABEL[lab.difficulty]}
          </span>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <span
            className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
              solved
                ? "text-success-700 bg-success-50 border-success-500/20"
                : "text-slate-500 bg-slate-50 border-slate-200"
            }`}
          >
            {solved ? "Completed" : lab.status === "in_progress" ? "In progress" : "Not started"}
          </span>
          <span className="text-[11px] text-slate-400">{lab.xp} XP</span>
        </div>

        {justSolved && (
          <div className="mt-4 rounded-lg border border-success-500/20 bg-success-50 px-4 py-3">
            <p className="text-sm text-success-700 font-medium">
              That request returned data that isn't yours — the reference code is below if you'd like to confirm it.
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono break-all">{justSolved}</p>
          </div>
        )}

        <div className="mt-6">
          {isGraphQL ? (
            <GraphQLConsole defaultQuery={lab.endpointHint} onResult={handleResult} />
          ) : (
            <BusinessRecordWorkplace lab={lab} onResult={handleResult} />
          )}
        </div>

        <div className="mt-4">
          <FlagSubmit labId={lab.id} onCorrect={refresh} />
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-white shadow-card">
          <button
            onClick={() => setHelpOpen((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-700"
          >
            <span>Need a hint?</span>
            <span className="text-slate-400">{helpOpen ? "Hide" : "Show"}</span>
          </button>
          {helpOpen && (
            <div className="border-t border-slate-200 px-4 py-4">
              <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">What you're looking for</div>
              <p className="mt-1 text-sm text-slate-700">{lab.description}</p>

              <div className="mt-3 text-xs font-medium text-slate-500 uppercase tracking-wide">Objective</div>
              <p className="mt-1 text-sm text-slate-700">{lab.objective}</p>

              <div className="mt-4 flex items-center justify-between">
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  Hints ({lab.revealedHints.length}/{lab.totalHints})
                </div>
                {lab.revealedHints.length < lab.totalHints && (
                  <button onClick={revealHint} disabled={busy} className="text-xs text-brand-600 hover:text-brand-700 font-medium">
                    Reveal next hint
                  </button>
                )}
              </div>
              <ol className="mt-2 flex flex-col gap-2">
                {lab.revealedHints.map((hint, i) => (
                  <li key={i} className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    {hint}
                  </li>
                ))}
              </ol>

              {solved && lab.solution && (
                <>
                  <div className="mt-4 text-xs font-medium text-slate-500 uppercase tracking-wide">Solution</div>
                  <p className="mt-1 text-sm text-slate-700">{lab.solution}</p>
                  <div className="mt-4 text-xs font-medium text-slate-500 uppercase tracking-wide">Remediation</div>
                  <p className="mt-1 text-sm text-slate-600">{lab.remediation}</p>
                </>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
