#3.43 — Written call records and explicit rental confirmation

The selected-agency rental detail includes an on-demand, bounded/paginated contact
history. No eager HTTP call, telephone integration or audio recording. History
requires rental.view/customer.view/vehicle.view/follow_up_view; recording additionally
requires follow_up_record and a pending versioned request. Agency authority never
unions across aggregate contexts. Legacy unversioned records have no draft controls.

Outcomes: no answer, callback requested, information, actual customer approval or
customer decline. Notes are optional and bounded2000; server records the completed
call time now. Optional next contact uses a visibly labelled device timezone and an
explicit ISO UTC instant; past, malformed and normalized nonexistent local times are
rejected. A callback requires its next date. Customer approval additionally requires
customer_validate/pricing.view/policy.view and a retained accepted quote with matching
scope/reservation. The exact saved total is shown; the call references that price ID.
Decline is recorded without automatic cancellation, refund, payment or debt creation.

History response version must equal the fresh rental detail; a mismatch reloads the
parent. Every recorded call reloads the rental/version. Latest explicit decision is
separate from pagination or a later information note. No version guessing in stored
rental state. Input/context changes cancel requests and erase history/private notes.
An uncertain write invalidates the local write version; refresh before retry, never
automatically duplicate. HTTP cancellation does not undo a server commit.

A separate confirmation action appears only after history is loaded at the current
version, latest actual decision approves the current accepted price, and independent
rental.confirm plus all native API read permissions are granted. A required reason
and current evidence IDs are sent; source/version/retained amount/decision/reason in
the confirmation echo are checked before refreshing the rental. Server rechecks
current policy, accepted geometry and locked availability. No automatic confirmation,
competitor cancellation, pickup or collection. Any uncertain confirmation/conflict
requires refreshing; no silent retry or optimistic confirmed state. All UI labels
are en/fr/ar and forms/tables use existing theme variables.

Verification evidence and backup SHAs are recorded in the backend companion doc
phase-3-scoped-call-confirmation-ui.md after final focused runs and production build.
Remaining: pending request editing/revisions and historical agreement UI; operational
handover/return/financial modules, platform console and broader V3 functionality.
