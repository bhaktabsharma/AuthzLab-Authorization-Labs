import { useState } from "react";
import RecordTable from "./RecordTable";

export default function GraphQLConsole({
  defaultQuery,
  onResult,
}: {
  defaultQuery: string;
  onResult?: (body: unknown) => void;
}) {
  const [query, setQuery] = useState(defaultQuery);
  const [variables, setVariables] = useState("");
  const [status, setStatus] = useState<number | null>(null);
  const [responseData, setResponseData] = useState<unknown>(null);
  const [rawText, setRawText] = useState("");
  const [showRaw, setShowRaw] = useState(false);
  const [variablesError, setVariablesError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setVariablesError(null);
    let parsedVariables: unknown = undefined;
    if (variables.trim()) {
      try {
        parsedVariables = JSON.parse(variables);
      } catch {
        setVariablesError("Variables must be valid JSON.");
        return;
      }
    }

    setBusy(true);
    try {
      const res = await fetch("/api/graphql", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables: parsedVariables }),
      });
      setStatus(res.status);
      const text = await res.text();
      setRawText(text);
      try {
        const parsed = JSON.parse(text);
        setResponseData(parsed);
        onResult?.(parsed);
      } catch {
        setResponseData(null);
      }
    } catch (err) {
      setStatus(null);
      setRawText(String(err));
    } finally {
      setBusy(false);
    }
  }

  const gqlErrors =
    responseData && typeof responseData === "object" && responseData !== null && "errors" in (responseData as object)
      ? ((responseData as { errors: { message: string }[] }).errors ?? [])
      : [];
  const gqlData =
    responseData && typeof responseData === "object" && responseData !== null && "data" in (responseData as object)
      ? (responseData as { data: unknown }).data
      : null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-card overflow-hidden">
      <div className="p-4 border-b border-slate-200 bg-slate-50">
        <label className="text-xs font-medium text-slate-500">Query</label>
        <textarea
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          rows={9}
          spellCheck={false}
          className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-700 outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
        />
        <label className="mt-3 block text-xs font-medium text-slate-500">Variables (optional)</label>
        <textarea
          value={variables}
          onChange={(e) => setVariables(e.target.value)}
          rows={2}
          placeholder="{}"
          spellCheck={false}
          className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-700 outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
        />
        {variablesError && <p className="mt-1 text-xs text-danger-600">{variablesError}</p>}
        <button
          onClick={send}
          disabled={busy}
          className="mt-3 rounded bg-brand-500 text-white text-sm font-medium px-4 py-1.5 hover:bg-brand-600 disabled:opacity-50"
        >
          Run query
        </button>
      </div>

      <div className="p-4">
        {status === null && rawText === "" ? (
          <p className="text-sm text-slate-400">Results will appear here once you run a query.</p>
        ) : (
          <>
            <div className="flex items-center gap-2 mb-3">
              <span className="text-xs text-slate-500">Status:</span>
              <span className={`text-xs font-semibold ${status && status < 300 ? "text-success-600" : "text-danger-600"}`}>
                {status ?? "—"}
              </span>
            </div>

            {gqlErrors.length > 0 && (
              <div className="rounded border border-danger-500/20 bg-danger-50 px-3 py-2 text-sm text-danger-700 mb-3">
                {gqlErrors.map((e, i) => (
                  <div key={i}>{e.message}</div>
                ))}
              </div>
            )}

            {gqlData !== null && (
              <div className="rounded border border-slate-200 p-3">
                <RecordTable data={gqlData} />
              </div>
            )}

            <button onClick={() => setShowRaw((v) => !v)} className="mt-3 text-xs text-slate-400 hover:text-slate-600">
              {showRaw ? "Hide raw response" : "View raw response"}
            </button>
            {showRaw && (
              <pre className="mt-2 p-3 rounded bg-slate-800 text-slate-100 text-xs overflow-auto max-h-64 whitespace-pre-wrap break-words">
                {rawText}
              </pre>
            )}
          </>
        )}
      </div>
    </div>
  );
}
