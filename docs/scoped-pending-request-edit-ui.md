#3.44 — Pending request editing in the shared intake form

The same intake form now accepts a fresh scoped rental detail for editing. Only a
versioned pending/review_required request without any accepted price may enter it.
Selected agency, rental.view/update and customer/vehicle view are required; create
permission alone never grants editing. Source ID/version are copied independently,
so an eventless mutation of the input version cannot authorize a stale form.
Accepted/confirmed/legacy records require their dedicated workflows.

Current customer/vehicle/date/place fields are prefilled from that authorized detail,
without automatically fetching unrelated lookup pages or current vehicle pricing.
Current relation IDs remain selectable; replacement IDs must come from scoped
paginated lookups. Date changes clear vehicle selection and its checked period;
whole-period availability must be fetched before selecting the original/replacement
car. Eventless date changes cannot bypass the stored period check.

PUT contains current expectedVersion and changed fields only, no status/payment/
price/scope/creator. Explicit blank optional places become null. An unchanged form
makes no HTTP write and asks the parent for a fresh detail. The native API retains
the saved daily rate for the same vehicle, independently rechecks permissions/source/
availability under locks and increments version only on change. A changed customer
or vehicle never comes from a freeform ID input.

While editing, price review and calls are unmounted, cancelling stale child work.
After success/cancel/reload the parent GET is authoritative; no client version/state
arithmetic is stored. Unexpected evidence or any uncertain edit error requires a
fresh request before another write; input stays visible and the cancel action becomes
Reload request. Context changes erase IDs/searches/places and cancel writes; this
cannot undo a committed server transaction. Labels en/fr/ar retain theme tokens.

Evidence/backup SHAs are recorded in backend companion doc after final checks.
Accepted agreement revision/history is the next integration; ordinary PUT does not
rewrite accepted terms. No full backend regression, deployment or new schema.
