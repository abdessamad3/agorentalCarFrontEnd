#3.47 — Cash/bank directory and actual account opening UI

The workspace includes a selected-agency Cash and bank accounts destination guarded
by report.financial_view. It becomes the first destination for a financial-only user
without borrowing operational permissions. Aggregate mode requires choosing an agency;
there is no union of financial authority or automatic request for company balances.
Changing destination cancels old operational loading; switching company/agency erases
and cancels private financial state. Other create actions close the financial view.

The directory uses bounded native pagination plus search, kind and active/archive/all
filters. A filter change restarts page1. Each ordinary cash/bank account shows its own
server-recorded balance, never a browser total. Scoped IDs, account kind/state/version,
opening evidence and money strings are verified. Missing/corrupt balances are an error,
not zero. Shared-bank channels are distinct selected-agency movement scopes with the
company balance hidden; unexpected balance/opening properties are discarded locally.
No direct bank connection, aggregate total or balance arithmetic is introduced.

Opening additionally requires financial.account_open, independently from viewing and
role/owner labels. The operator enters an explicit account name/kind, actual nonnegative
opening amount (zero allowed), actual past opening time and reason. No invented funds
or date. Decimal comma normalizes as an exact string without rounding. Device timezone
is labelled, normalized impossible dates/future times rejected, explicit UTC offset
sent. Opening funds remain retained ledger evidence, not rental income/customer payment.

An immutable UUID command keeps name/kind/amount/time/reason for explicit identical
retry after uncertain responses. Busy guards prevent duplicate clicks. A definitive
4xx requires refreshing the directory before a new opening command; uncertainty or
unverified successful echo retains the original command. Opening proof must match
scope, account type/name, actual opening amount and time; its current recorded balance
may already include genuine subsequent movements and is never reset to opening funds.
Success reloads the server directory. Input/context changes cancel HTTP and erase state,
which does not undo server commits. Retry state is in the current component session;
no cross-browser durable-draft guarantee is claimed. Review existing accounts before
re-entering an uncertain opening after navigating/reloading.

Labels en/fr/ar and responsive forms/tables use existing design variables. Opening
agency-owned bank accounts does not create or attach shared company bank accounts.
Statement, archive/restore, correction and transfer UI remain subsequent V3 work.
Focused verification/build and Git backup references are in the backend companion doc.
Per the latest user request, stop for discussion after finishing this pending increment.
