#3.46 — Scoped actual receipt entry and rental payment history

The rental detail has an on-demand paginated payment history, with native rental/
customer/vehicle/pricing read permissions plus payment.record or financial view in
the selected agency. Aggregate rights never become write/read authority. Legacy
unversioned rentals have no controls. Payment history version must match the freshly
read rental or the parent is reloaded before writing. Only confirmed, priced rentals
and a separate payment.record grant may enter the actual receipt form.

Receiving options load only on request through the minimal native receiving-options
API, separately paginated. Store only ID/name/cash-or-bank kind; account balances are
never requested, retained or inferred from this permission. The selected account must
belong to the current option page. Empty options direct the operator to an authorized
account opener; account setup UI is subsequent work. No direct bank integration.

The operator enters an actual positive decimal amount, actual past receipt time and
required note. Decimal comma is normalized as a string without rounding, arithmetic
or float accounting. Device timezone is clearly labelled; local time round-trips are
validated then sent with explicit UTC offset. Use current time is an explicit action.
The server alone checks current outstanding principal, source/authority/ledger/account
and account opening time under locks. This form explicitly does not retain excess as
credit; dedicated credit/refund/correction/receipt-print UI remains subsequent work.

An immutable command retains version, UUID request key, account, normalized amount,
exact receipt time, reason and false excess consent. Busy guards prevent duplicate
clicks. After a transient/network failure, inputs cannot create a new command; only
explicit identical retry or history refresh is available. The native idempotency key
and source version remain unchanged on retry. Definitive4xx or unexpected evidence
requires history reload before another entry. A success proof must retain account/
amount/allocation/time/version/reason and no excess; parent GET is authoritative.
No automatic collection, retry, pickup, balance computation or success on uncertainty.
Cancelling HTTP/context does not undo a committed transaction.

History distinguishes original receipt amount, current corrected receipt amount,
effective rental allocation and void status. Historic receipt-after-payment balance
is not presented as a current outstanding balance. Actual collection capability does
not imply general financial reporting/account-balance authority. All labels en/fr/ar
use existing theme tokens. Current UI currency matches the native MAD receipt API.
Verification/build references and backups are recorded in backend companion doc.
