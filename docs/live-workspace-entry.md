#3.33 — Live verified company/agency workspace entry

Protected navigation now waits for fresh self bootstrap. Mandatory password change
precedes company discovery. Explicit legacy mode preserves V1 routes. Scoped and
platform identities enter /workspace instead of inheriting global-role V1 menus.
A staff ROLE_USER is sufficient for tenant entry: membership roles/permissions come
from self-only workspace access responses, never a global owner/admin-role cast.
The platform entry is isolated and currently provides only personal/password/logout
navigation: the complete platform management console is still pending.

The root mounts protected outlets only when mode/route agree. Legacy bureau/logo
refresh runs only after explicit legacy confirmation; the fresh self bureau avoids
a second unguarded callback. Cached bureau/name/logo are cleared before entry and
on identity invalidation; pending legacy branding requests are cancelled. Old tenant
outlets unmount on identity change. Private document components retain their own
cancellation/Blob URL cleanup. Activity tracking starts only after verified entry.

The chooser asks first when multiple companies are available, auto-enters a single
company, and supports all permitted agencies or one agency. Aggregate mode waits
for every agency's access response, keeps authority separately per agency and never
unions write authority. One denial/invalid response fails closed. Explicit-agency
writes still require headers(true)/selected authority; this increment adds no writes.

Converted fleet/customer/rental lists use explicit company/optional agency headers,
never the legacy bureau query cache. Only permitted list tabs appear. Records are
checked against the requested/authorized agency before rendering. Money is optional
and checked per row agency; missing/unauthorized values render an em dash rather
than an invented zero. Backend rental visibility flags also apply. Scope changes
cancel business reads including pending auth refresh/retry, clear rows/filters and
remove old results before a new company response. Search and server pagination;
fleet/rental period filters; fleet all is the initial filter and availability needs
both dates for the complete selected period.

The UI is translated in en/fr/ar and responsive, with horizontal mobile list tabs,
labelled selectors, status/error messages and inherited CSS design tokens. This is
the live read workspace foundation, not a claim that all44 V3 destinations are done.
Detail screens/forms and remaining permission-aware modules are subsequent work.
No global tenant interceptor is attached: converted list transport supplies exact
scope itself; unconverted V1 screens are not presented as tenant functionality.

Verification:75 focused Chrome cases in live-workspace-final-ui.xml plus14 distinct
root integration/private document cases in workspace-shell-private-ui.xml =89 cases,
no failures/errors/skips. Assertion totals are uncounted (reporter writes0).
Production build result: see live-workspace-production-build.log/.exit. No backend
full regression, deployment, API restart or production migration.
