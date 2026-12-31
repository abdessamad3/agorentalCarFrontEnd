#3.42 — Server-reviewed rental price acceptance

The selected-agency rental detail offers an explicit server preview with current
version and independent view/update/customer/vehicle/pricing/policy permissions.
Aggregate contexts cannot write. No eager quote request. The widget validates scoped
source IDs, request dates/locations, version, exact decimal strings, policy results
and daily breakdown, then retains and submits the complete reviewed JSON unchanged.
Server seasonal days and optional extra hours/cap are shown; no browser arithmetic.
Daily rows paginate by20; optional details keep the main price view simple.

Separate rental.price_accept and nonempty reason are required. Policy violations
block acceptance. Acceptance echo must retain the same scoped snapshot and reason;
object key order is ignored, list order and scalar types remain strict. Fresh parent
GET reloads the version and accepted evidence; rental remains pending, with payment
fields hidden unless independently allowed. No call/approval/confirmation/payment
or competitor cancellation is implied. Next work integrates those explicit stages.

Context/input changes cancel/erase private state. Version mismatch disables stale
acceptance.4xx authority/conflict/validation errors invalidate the candidate; a
manual identical retry after transient failures uses the backend idempotency contract.
No automatic retry/repricing or undo-of-committed-HTTP claim. Labels en/fr/ar use
existing theme tokens and responsive tables/forms.

Evidence: price-review-final-ui.xml/log/exit41 focused clean Chrome cases, including
parent reload integration; connected-price-review.xml/log/exit49 API cases173
assertions, including actual customer/car/request -> accepted price, zero financial,
confirmation or follow-up rows. Earlier26 browser cases overlap. Browser assertions0
means uncounted. Last production UI build3.41 passed; no new build claimed. No full
backend regression, production migration, API restart/deploy or preview server.
