#3.36 — Scoped rental detail and retained quote visibility

Rental list rows open a read-only detail using explicit company/record-agency
headers, even in aggregate view. Response reservation ID and agency must match.
Scope changes cancel callbacks and clear old identity, financial values and quote.
No side-effecting quote preview, price recalculation or automatic confirmation.

Operational rental state, pricing state and payment state are separate fields.
The payment section requires both the same agency's financial permission and the
server amountsVisible flag. Customer and car identity require their own same-agency
permissions; customer visibility also respects the server flag. Optional money is
not replaced with zero and no new balance is calculated in the browser.

An accepted quote is shown only when its company/agency/reservation evidence and
currency/amount are valid and the same agency grants all required pricing/customer/
vehicle/policy rights plus financial or rental-agent quote authority. Its amount
and currency come from the retained accepted snapshot, never current car prices or
current posted totals. A quotation-authorized rental agent can see that agreement
without gaining collected-payment access. Currency is supplied by the snapshot.

The component adds no create/edit/payment/cancellation/refund actions. Those
workflows and additional statement/history detail remain subsequent V3 integration.
New labels are translated in en/fr/ar and use existing responsive design tokens.

Evidence: rental-detail-final-ui.xml/log/exit; earlier10 parent/root cases overlap.
Last production build3.33; this increment compiled in focused browser bundles.
No backend full regression, migrations/deploy, API restart or preview server.
