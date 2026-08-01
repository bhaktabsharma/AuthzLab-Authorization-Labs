import { ROLE_LABEL, roleBadgeClasses } from "../lib/roles";
import type { CurrentUser } from "../types/auth";

export default function UserBadge({ user }: { user: CurrentUser }) {
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex items-center gap-2.5">
      <div className="h-8 w-8 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center text-xs font-semibold">
        {initials}
      </div>
      <div className="leading-tight">
        <div className="text-sm font-medium text-slate-800">{user.name}</div>
        <div className={`inline-block mt-0.5 rounded border px-1.5 py-0 text-[10px] font-medium ${roleBadgeClasses(user.role)}`}>
          {ROLE_LABEL[user.role]}
        </div>
      </div>
    </div>
  );
}
