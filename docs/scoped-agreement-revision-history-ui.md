#3.45 — Explicit pending-agreement revision and retained history UI

The shared request form has an explicit revision mode, distinct from normal pending
PUT. Only a selected-agency unconfirmed accepted agreement may enter it, with all
native history/revision/update and relation/pricing/policy permissions. The active
saved quote must match company, agency, rental and independently retained price ID.
No owner/manager label or ordinary update grant bypasses that check.

The customer remains fixed, including a programmatically changed disabled control.
A nonempty bounded reason is required. Proposals contain changed vehicle/dates/places
only; date changes require a fresh whole-period car lookup. Empty geometry proposals
are allowed for explicit policy review with a reason. POST revise-agreement includes
current version, active price ID, reason and changes, never price/customer/status/
payment fields. Native server retains the old price/call evidence and returns the
request to price review; new terms require fresh acceptance and customer approval.
The UI checks source/result versions, previous price ID, reason, resulting geometry
and state before parent reload, without mutating the old accepted evidence locally.
No confirmed amendment, silent reprice, automatic call/confirmation/payment/cancel.

On-demand agreement history is a separate read capability: history/relation/pricing/
policy permissions plus update or financial view in the selected agency. Bounded
paginated saved prices distinguish active and previous agreements; summary active
flags must agree with the server active-price ID. Retained quote detail is fetched
only for a listed ID and validates company/agency/rental before showing saved amount,
time, reason, timezone and original dates/places. Revisions paginate separately and
show previous price ID plus before/after vehicle/dates/places. No current car price
lookup, recalculation or edit action is inferred from history-read authority.

Context/input changes erase private state/cancel requests. Conflicts/uncertain writes
require a fresh request before retry; native idempotency remains authoritative. Loaded
history at another request version asks for a fresh parent detail. History is advisory;
all writes reauthorize/revalidate current locked source on the server. Labels en/fr/ar,
existing theme tokens and mobile-friendly forms. No full regression/deploy/schema.
Verification and backup references are in backend companion doc after final checks.
