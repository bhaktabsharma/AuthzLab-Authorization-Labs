import { useState } from "react";
import { apiFetch } from "../lib/api";

export default function FlagSubmit({ labId, onCorrect }: { labId: string; onCorrect: () => void }) {
  const [flagInput, setFlagInput] = useState("");
  const [result, setResult] = useState<"correct" | "incorrect" | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!flagInput.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await apiFetch<{ correct: boolean }>(`/labs/${labId}/submit-flag`, {
        method: "POST",
        body: JSON.stringify({ flag: flagInput.trim() }),
      });
      setResult(res.correct ? "correct" : "incorrect");
      if (res.correct) onCorrect();
    } catch {
      setResult("incorrect");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-card p-5">
      <label className="text-xs font-medium text-slate-500">
        Found something that shouldn't be visible? Submit the reference code below to confirm.
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          value={flagInput}
          onChange={(e) => {
            setFlagInput(e.target.value);
            setResult(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="AUTHZLAB{...}"
          spellCheck={false}
          className="flex-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-mono outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
        />
        <button
          onClick={submit}
          disabled={busy}
          className="rounded bg-slate-800 text-white text-sm font-medium px-4 py-1.5 hover:bg-slate-700 disabled:opacity-50 shrink-0"
        >
          Submit
        </button>
      </div>
      {result === "correct" && <p className="mt-1.5 text-xs text-success-600 font-medium">Confirmed — nice work.</p>}
      {result === "incorrect" && <p className="mt-1.5 text-xs text-danger-600">That's not quite it — keep looking.</p>}
    </div>
  );
}
