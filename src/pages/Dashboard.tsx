import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import StatCard from "../components/StatCard";
import CategoryCard from "../components/CategoryCard";
import UserBadge from "../components/UserBadge";
import { useAuth } from "../hooks/useAuth";
import { apiFetch } from "../lib/api";
import type { CategoryWithProgress, DashboardStats } from "../types/lab";

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [categories, setCategories] = useState<CategoryWithProgress[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: CategoryWithProgress[] }>("/categories"),
      apiFetch<DashboardStats>("/stats"),
    ]).then(([catData, statData]) => {
      setCategories(catData.categories);
      setStats(statData);
      setLoading(false);
    });
  }, []);

  async function handleLogout() {
    await logout();
    navigate("/login");
  }

  if (!user) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div>
            <div className="text-base font-semibold text-slate-800">AuthzLab</div>
            <div className="text-xs text-slate-500">Authorization &amp; access-control practice environment</div>
          </div>
          <div className="flex items-center gap-4">
            <UserBadge user={user} />
            <button
              onClick={handleLogout}
              className="text-xs text-slate-500 hover:text-slate-800 transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        {loading || !stats ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              <StatCard label="Planned Labs" value={stats.totalPlannedLabs} />
              <StatCard label="Available" value={stats.totalRegisteredLabs} />
              <StatCard label="Completed" value={stats.completed} accent="brand" />
              <StatCard label="Remaining" value={stats.remaining} accent="warning" />
              <StatCard label="XP" value={stats.xp} accent="brand" />
              <StatCard label="Level" value={stats.level} accent="warning" />
              <StatCard label="Hints Used" value={stats.hintsUsedCount} accent="danger" />
            </div>

            <h2 className="mt-8 mb-3 text-sm font-semibold text-slate-600">Practice categories</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {categories.map((cat) => (
                <Link key={cat.slug} to={`/category/${cat.slug}`}>
                  <CategoryCard category={cat} />
                </Link>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
