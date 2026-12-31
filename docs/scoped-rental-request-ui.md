#3.41 — Scoped pending rental request intake

The workspace offers New rental request only with rental.create, customer.view and
vehicle.view in a selected agency. Scoped paginated customer lookup and full-period
available vehicle lookup provide IDs; user-supplied IDs outside those results cannot
submit. Search changes restart pagination. Changing dates cancels stale availability
and clears the car selection. Context/input changes erase lookups/searches/form data
and cancel callbacks; relation authority is never combined across aggregate agencies.

Dates are company-local datetime strings, not browser UTC conversions. No dates,
car price or customer identity are invented. Optional delivery/return locations are
trimmed and bounded. Payload contains only looked-up IDs, dates and optional places;
no scope/creator/status/version/price/payment fields. The server rechecks availability
under locks. Conflict preserves input without automatically retrying or cancelling
competing requests. A valid pending/review-required/versioned response is required
before opening a freshly scoped rental detail. A create-only grant does not gain
rental-view rights through success navigation.

Intake is not price acceptance, customer validation, confirmation, pickup or payment.
Backend base-rate-only provisional figures are deliberately not presented as an
agreed price. The request remains pending and financial fields stay hidden until
later authorized workflow. No exactly-once create or undo-of-committed-HTTP claim.

Labels en/fr/ar; responsive search/select/pagination/forms use existing design tokens.
Dynamic admin field policy, pending edit, review/call/confirmation and remaining
operational/financial modules are subsequent integration, not silently skipped.

Evidence: rental-request-final-ui.xml/log/exit (46 clean focused browser cases),
fresh-rental-intake.xml/log/exit (41 clean actual API cases169 assertions, including new
company -> name-only customer -> scoped car -> pending request with no money).
Production UI build rental-request-production-build.log/.exit passed; existing legacy
CSS budget/CommonJS warnings remain. Reporter browser assertions0 means uncounted. Earlier23 affected
browser checks overlap. No backend full regression, production migration, API
restart/deploy or preview server. Companion backend3.39 is required for car setup.
