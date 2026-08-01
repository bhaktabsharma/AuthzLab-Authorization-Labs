function humanizeKey(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function ValueCell({ value }: { value: unknown }) {
  if (value === null || value === undefined) {
    return <span className="text-slate-400">—</span>;
  }
  if (typeof value === "boolean") {
    return <span>{value ? "Yes" : "No"}</span>;
  }
  if (typeof value === "number" || typeof value === "string") {
    return <span className="break-words">{String(value)}</span>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-slate-400">(none)</span>;
    if (value.every((v) => !isPlainObject(v) && !Array.isArray(v))) {
      return <span>{value.join(", ")}</span>;
    }
    return (
      <div className="flex flex-col gap-2">
        {value.map((item, i) => (
          <div key={i} className="rounded border border-slate-200 bg-slate-50 p-2">
            <RecordTable data={item} />
          </div>
        ))}
      </div>
    );
  }
  if (isPlainObject(value)) {
    return (
      <div className="rounded border border-slate-200 bg-slate-50 p-2">
        <RecordTable data={value} />
      </div>
    );
  }
  return <span>{String(value)}</span>;
}

export default function RecordTable({ data }: { data: unknown }) {
  if (!isPlainObject(data)) {
    return <div className="text-sm text-slate-600">{String(data)}</div>;
  }
  const entries = Object.entries(data);
  if (entries.length === 0) {
    return <div className="text-sm text-slate-400">(empty)</div>;
  }
  return (
    <table className="w-full text-sm">
      <tbody>
        {entries.map(([key, value]) => (
          <tr key={key} className="align-top border-b border-slate-100 last:border-0">
            <td className="py-1.5 pr-3 text-slate-500 font-medium whitespace-nowrap w-1/3">
              {humanizeKey(key)}
            </td>
            <td className="py-1.5 text-slate-800 font-mono text-[13px]">
              <ValueCell value={value} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
