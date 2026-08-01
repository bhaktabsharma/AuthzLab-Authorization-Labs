import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../lib/api";
import { useAuth } from "../hooks/useAuth";
import { roleBadgeClasses, ROLE_LABEL } from "../lib/roles";
import type { SeedAccount } from "../types/auth";

export default function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<SeedAccount[]>([]);
  const [defaultPassword, setDefaultPassword] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch<{ accounts: SeedAccount[]; defaultPassword: string }>("/auth/accounts").then(
      (data) => {
        setAccounts(data.accounts);
        setDefaultPassword(data.defaultPassword);
      }
    );
  }, []);

  useEffect(() => {
    if (user) navigate("/", { replace: true });
  }, [user, navigate]);

  async function handleSwitch(account: SeedAccount) {
    setError(null);
    setBusy(true);
    try {
      await login(account.email, defaultPassword);
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-6 py-12">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-semibold text-slate-800">AuthzLab</h1>
        <p className="mt-2 text-sm text-slate-500">
          Choose a practice account below, or sign in manually. Every seed
          account shares the password{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-mono text-slate-700">
            {defaultPassword || "…"}
          </code>{" "}
          — authentication here is infrastructure for the labs, not the challenge itself.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-danger-500/20 bg-danger-50 px-4 py-3 text-sm text-danger-700">
            {error}
          </div>
        )}

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {accounts.map((account) => (
            <button
              key={account.id}
              disabled={busy}
              onClick={() => handleSwitch(account)}
              className="text-left rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-card hover:border-brand-500/40 transition-colors disabled:opacity-50"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium text-sm text-slate-800">{account.name}</span>
                <span
                  className={`rounded border px-2 py-0.5 text-[10px] font-medium ${roleBadgeClasses(
                    account.role
                  )}`}
                >
                  {ROLE_LABEL[account.role]}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500">{account.email}</div>
              {account.organizationName && (
                <div className="mt-1 text-xs text-slate-400">{account.organizationName}</div>
              )}
            </button>
          ))}
        </div>

        <div className="mt-10 border-t border-slate-200 pt-8">
          <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide">
            Manual sign-in
          </h2>
          <form onSubmit={handleManualSubmit} className="mt-3 flex flex-col gap-3 max-w-sm">
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-brand-500 text-white font-medium px-3 py-2 text-sm hover:bg-brand-600 disabled:opacity-50"
            >
              Sign in
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
