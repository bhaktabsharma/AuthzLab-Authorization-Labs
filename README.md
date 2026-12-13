# AuthzLab

A self-contained, local, offline practice laboratory for **IDOR, BOLA, and
broken authorization vulnerabilities** — horizontal and vertical privilege
escalation, broken function-level authorization, multi-tenant isolation
failures, GraphQL authorization bugs, and real-world bypass techniques.

**121 labs across 18 categories.** Every lab is a small, realistic internal
tool (an order-management console, a helpdesk, a billing portal, an admin
panel, ...) with a genuine, intentional authorization bug behind it — not a
raw "here's an endpoint, go hack it" challenge page.

This is a deliberately vulnerable application for learning purposes only.
Run it locally, never expose it to the internet or deploy it anywhere public.

## Run it

```bash
cd authzlab
npm install
npm run dev
```

Then open **http://localhost:3000**.

That's it — no Docker, no external database, no internet connection needed
after `npm install`. Data lives in a local SQLite file (`authzlab.db`),
created and seeded automatically the first time the server starts.

## Test accounts

The login screen shows an account switcher — every seeded account shares the
password `Password123!` (shown right on the screen; authentication here is
infrastructure, not a challenge).

| Account | Role | Organization |
|---|---|---|
| alice@acme.test | User | Acme Corp |
| bob@acme.test | User | Acme Corp |
| charlie@beta.test | User | Beta Corp |
| david@beta.test | User | Beta Corp |
| moderator@acme.test | Moderator | Acme Corp |
| support@authzlab.test | Support Agent | — (cross-org) |
| manager@acme.test | Org Manager | Acme Corp |
| admin@authzlab.test | Administrator | — |
| superadmin@authzlab.test | Super Admin | — |

## How a lab works

Open any lab from the dashboard and it loads as a branded internal tool
matching its resource — an order-lookup form styled like a real retailer's
order page, a helpdesk ticket viewer, a billing portal, a file manager, an
admin console — instead of a raw request builder. Look up or submit a
record with the friendly fields provided; results render as a clean record
card. Raw HTTP details (method, path, payload, response) are always
available behind a "View technical details" toggle for anyone who wants
them.

Most labs auto-detect success the moment your request actually crosses the
authorization boundary it's testing (not just when you hit the endpoint —
viewing your own data never solves anything). Every lab also has an
explicit **flag submission** box if you'd rather confirm manually. Hints
and the full solution/remediation write-up live behind a collapsed "Need a
hint?" panel so they don't spoil the page by default. "Reset scenario"
restores any data a lab modified or deleted back to its seeded state.

## The 18 categories

| # | Category | Labs |
|---|---|---|
| 1 | IDOR Fundamentals | 10 |
| 2 | User & Profile Objects | 5 |
| 3 | Orders & Transactions | 5 |
| 4 | Files & Documents | 6 |
| 5 | API BOLA | 12 |
| 6 | Horizontal Privilege Escalation | 9 |
| 7 | Vertical Privilege Escalation | 9 |
| 8 | Function-Level Authorization | 6 |
| 9 | Multi-Tenant Authorization | 11 |
| 10 | Nested Object Authorization | 6 |
| 11 | Indirect Object References | 5 |
| 12 | HTTP Method Authorization | 4 |
| 13 | Batch / Bulk Authorization | 3 |
| 14 | Property-Level Authorization | 4 |
| 15 | GraphQL Authorization | 6 |
| 16 | Advanced / Chained Authorization | 5 |
| 17 | Real-World Bug Bounty Scenarios | 5 |
| 18 | Authorization Bypass Techniques | 10 |
| | **Total** | **121** |

See `AuthzLab-Implementation-Plan.md` for the full lab-by-lab matrix,
architecture notes, and design tokens.

## Running the automated tests

```bash
npm test
```

Runs against an isolated SQLite file (`test-authzlab.db`), never your dev
database. Covers:
- Unit tests for the authorization engine's secure/vulnerable checkers and flag logic
- The full auth flow (login, session persistence, logout)
- Structural validation across all 121 registered labs (no duplicate ids, complete metadata, every category's count matches the plan)
- Representative end-to-end solver tests across all 18 categories, run as real HTTP requests against the real app and a real seeded database — including reset-hygiene checks (delete → reset restores the exact original data; a role-escalation exploit → reset restores the original role)

## Architecture

- **Frontend:** React + Vite + Tailwind, served on `:3000`
- **Backend:** Express + TypeScript, proxied from `:3000` to an internal `:4000`
- **Database:** SQLite via `better-sqlite3` + Drizzle ORM, auto-migrated and auto-seeded on first boot
- **GraphQL:** a real `graphql-js` schema at `POST /api/graphql` (Category 15)

Every lab is built on one of a handful of shared factories
(`server/labs/shared/*LabFactory.ts`) wrapping a small authorization engine
(`server/authorization/secure.ts` vs `vulnerable.ts`) — each lab wires its
route to a named vulnerable check, never a global toggle, so nothing a
learner does to one lab affects any other. New labs register themselves in
`server/labs/index.ts`.

## A note on scope

This project is intentionally vulnerable by design, scoped strictly to
authorization failures (IDOR, BOLA, privilege escalation, tenant isolation,
etc.). It does not intentionally include SQL injection, XSS, CSRF, SSRF, or
other unrelated vulnerability classes — keep it that way if you extend it.

## License

MIT. See [LICENSE](LICENSE).
