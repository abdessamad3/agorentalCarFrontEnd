#3.40 — Live scoped vehicle forms and explicit sold filter

The workspace exposes Add vehicle only with vehicle.create + pricing.manage in an
explicitly selected agency. Positive returned ID/company/agency must match before
opening the checked detail/private gallery. No image-upload permission is inferred.
Metadata editing requires vehicle.update in the matching selected agency and an
editable source; rate control is disabled without pricing.manage and omitted even
if its disabled control is changed programmatically. Retired profile correction,
state transitions, purchase/compliance and weekly/monthly fields remain separate.

Real year/mileage/fuel/make/model/rate are required by the current backend contract;
no actual year, odometer or price is fabricated. Technical fields use fixed allowed
keys/types/lengths. Money is sent as exact two-decimal strings, including comma input;
integers stay integers, optional clears stay null, and updates include changed fields
only. Unknown purchase/image/status fields never enter the body. No-op formatting
changes do not write again. Context changes cancel callbacks and clear the form.
No exactly-once or undo-of-committed-HTTP claim is made for create cancellation.

One status selector supports the existing ordinary/all, full-period available,
booked and explicit sold choices. Sold clears/hides rental-period inputs, carries
voitureStatus=vendu and cannot inherit an available label. Returning to All uses
the ordinary default that hides sold/archive. Other agreed status/multiselect/
manual-stop combinations are still subsequent work, not claimed finished here.

New profile creation keeps V1 draft state, not an automatic lifecycle activation.
Labels use en/fr/ar and existing responsive CSS tokens. Dynamic admin field rules
and remaining vehicle workflow/finance tabs are not claimed implemented by this form.

48 clean focused Chrome cases:14 vehicle form,13 parent chooser,11 detail/gallery,
8 converted-list transport,2 root integration.0 errors/failures/skips; reporter
assertions0 means uncounted. Evidence vehicle-form-final-ui.xml/log/exit. Earlier28/43
checks overlap. Last production build3.37 passed; this increment compiled in focused
browser bundles. No backend full regression, migration/deploy, API restart or preview.
Backend3.39 must accompany this UI: scoped profile endpoints, rate protection and
sold filter129 cases533 assertions verified. Next: pending rental request form.
