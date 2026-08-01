import type { JSX } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./hooks/useAuth";
import Dashboard from "./pages/Dashboard";
import Login from "./pages/Login";
import CategoryLabs from "./pages/CategoryLabs";
import LabDetail from "./pages/LabDetail";

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <Dashboard />
          </RequireAuth>
        }
      />
      <Route
        path="/category/:slug"
        element={
          <RequireAuth>
            <CategoryLabs />
          </RequireAuth>
        }
      />
      <Route
        path="/lab/:id"
        element={
          <RequireAuth>
            <LabDetail />
          </RequireAuth>
        }
      />
    </Routes>
  );
}
