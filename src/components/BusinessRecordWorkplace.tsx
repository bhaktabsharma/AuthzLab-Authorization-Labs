import { useState } from "react";
import RecordTable from "./RecordTable";
import {
  WORKPLACE_CONFIG,
  inferWorkplaceKind,
  deriveTemplate,
  extractParamNames,
  buildPath,
  friendlyParamLabel,
  actionLabelForMethod,
} from "../lib/workplace";
import type { LabDetail } from "../types/lab";

const ACCENT_BG: Record<string, string> = {
  brand: "bg-brand-500",
  success: "bg-success-500",
  warning: "bg-warning-500",
  danger: "bg-danger-500",
};
const ACCENT_TEXT: Record<string, string> = {
  brand: "text-brand-700 bg-brand-50",
  success: "text-success-700 bg-success-50",
  warning: "text-warning-700 bg-warning-50",
  danger: "text-danger-700 bg-danger-50",
};

function StatusPill({ status }: { status: string }) {
  const positive = /paid|delivered|closed|resolved|active|completed/i.test(status);
  const negative = /cancelled|failed|overdue|open/i.test(status);
  const cls = positive
    ? "text-success-700 bg-success-50 border-success-500/20"
    : negative
    ? "text-warning-700 bg-warning-50 border-warning-500/20"
    : "text-slate-600 bg-slate-100 border-slate-200";
  return <span className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${cls}`}>{status}</span>;
}

export default function BusinessRecordWorkplace({
  lab,
  onResult,
}: {
  lab: LabDetail;
  onResult?: (body: unknown) => void;
}) {
  const kind = inferWorkplaceKind(lab);
  const config = WORKPLACE_CONFIG[kind];
  const template = deriveTemplate(lab);
  const paramNames = extractParamNames(template);
  const methods = lab.method.split("/").map((m) => m.trim());
  const needsAuthHeader = /Authorization:\s*Bearer/i.test(lab.endpointHint);

  const [method, setMethod] = useState(methods[0]);
  const [paramValues, setParamValues] = useState<Record<string, string>>({});
  const [details, setDetails] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [status, setStatus] = useState<number | null>(null);
  const [responseData, setResponseData] = useState<unknown>(null);
  const [rawText, setRawText] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const needsDetails = method !== "GET";
  const lastPath = buildPath(lab.id, template, paramValues);

  async function send() {
    setDetailsError(null);
    let body: string | undefined;
    if (needsDetails && details.trim()) {
      try {
        JSON.parse(details);
        body = details;
      } catch {
        setDetailsError("That doesn't look like valid JSON — check for missing quotes or commas.");
        return;
      }
    }

    setBusy(true);
    try {
      const headers: Record<string, string> = {};
      if (body) headers["Content-Type"] = "application/json";
      if (authToken.trim()) {
        headers["Authorization"] = authToken.trim().toLowerCase().startsWith("bearer")
          ? authToken.trim()
          : `Bearer ${authToken.trim()}`;
      }

      const path = buildPath(lab.id, template, paramValues);
      const res = await fetch(path, { method, credentials: "same-origin", headers, body });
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
      setResponseData(null);
    } finally {
      setBusy(false);
    }
  }

  const recordData =
    responseData && typeof responseData === "object" && responseData !== null && "data" in (responseData as object)
      ? (responseData as { data: unknown }).data
      : null;
  const errorMessage =
    responseData && typeof responseData === "object" && responseData !== null && "error" in (responseData as object)
      ? String((responseData as { error: unknown }).error)
      : null;

  const headline =
    recordData && typeof recordData === "object" && !Array.isArray(recordData)
      ? (recordData as Record<string, unknown>)
      : null;
  const headlineTitle = headline ? (headline.title ?? headline.subject ?? headline.name) : undefined;
  const headlineStatus = headline?.status;

  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-card overflow-hidden">
      {/* Letterhead */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-3">
        <div className={`h-9 w-9 rounded-md ${ACCENT_BG[config.accent]} text-white flex items-center justify-center text-xs font-bold shrink-0`}>
          {config.monogram}
        </div>
        <div>
          <div className="text-sm font-semibold text-slate-800">{config.siteName}</div>
          <div className="text-xs text-slate-400">{config.breadcrumb}</div>
        </div>
      </div>

      <div className="p-5">
        <p className="text-sm text-slate-500 mb-4">{config.intro}</p>

        {methods.length > 1 && (
          <div className="mb-4 flex gap-1.5">
            {methods.map((m) => (
              <button
                key={m}
                onClick={() => setMethod(m)}
                className={`rounded px-3 py-1.5 text-xs font-medium border ${
                  method === m
                    ? "bg-brand-500 text-white border-brand-500"
                    : "bg-white text-slate-600 border-slate-300 hover:border-brand-500/50"
                }`}
              >
                {actionLabelForMethod(m)}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {paramNames.map((name) => (
            <div key={name}>
              <label className="text-xs font-medium text-slate-500">{friendlyParamLabel(name)}</label>
              <input
                value={paramValues[name] ?? ""}
                onChange={(e) => setParamValues((prev) => ({ ...prev, [name]: e.target.value }))}
                placeholder="1"
                className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
              />
            </div>
          ))}
        </div>

        {needsAuthHeader && (
          <div className="mt-3">
            <label className="text-xs font-medium text-slate-500">API Token</label>
            <input
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
              placeholder="atk_..."
              spellCheck={false}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-mono outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            />
          </div>
        )}

        {needsDetails && (
          <div className="mt-3">
            <label className="text-xs font-medium text-slate-500">Additional details (JSON)</label>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder='e.g. {"status": "cancelled"}'
              rows={3}
              spellCheck={false}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs font-mono outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            />
            {detailsError && <p className="mt-1 text-xs text-danger-600">{detailsError}</p>}
          </div>
        )}

        <button
          onClick={send}
          disabled={busy}
          className="mt-4 rounded bg-brand-500 text-white text-sm font-medium px-5 py-2 hover:bg-brand-600 disabled:opacity-50"
        >
          {actionLabelForMethod(method)}
        </button>

        {/* Results */}
        {(status !== null || rawText) && (
          <div className="mt-5 pt-5 border-t border-slate-200">
            {errorMessage && (
              <div className="rounded border border-danger-500/20 bg-danger-50 px-3 py-2 text-sm text-danger-700">
                {errorMessage}
              </div>
            )}

            {recordData !== null && !errorMessage && (
              <div className="rounded-lg border border-slate-200 overflow-hidden">
                {Boolean(headlineTitle || headlineStatus) && (
                  <div className={`px-4 py-3 flex items-center justify-between ${ACCENT_TEXT[config.accent]}`}>
                    <span className="text-sm font-semibold">{headlineTitle ? String(headlineTitle) : config.breadcrumb}</span>
                    {typeof headlineStatus === "string" && <StatusPill status={headlineStatus} />}
                  </div>
                )}
                <div className="px-4 py-3">
                  <RecordTable data={recordData} />
                </div>
              </div>
            )}

            <button onClick={() => setShowAdvanced((v) => !v)} className="mt-3 text-xs text-slate-400 hover:text-slate-600">
              {showAdvanced ? "Hide technical details" : "View technical details"}
            </button>
            {showAdvanced && (
              <div className="mt-2 text-xs">
                <div className="text-slate-500">
                  <span className="font-mono">{method}</span> <span className="font-mono">{lastPath}</span> &middot; status {status ?? "—"}
                </div>
                <pre className="mt-2 p-3 rounded bg-slate-800 text-slate-100 overflow-auto max-h-64 whitespace-pre-wrap break-words">
                  {rawText}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
