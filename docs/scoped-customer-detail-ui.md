#3.35 — Scoped customer detail/document actions

Customer list rows now open a checked customer ID/agency response with basic
identity/contact/permit fields. Financial values are optional and require the
record agency's financial permission; actual zero is distinct from missing money.
Read headers are explicit for the row agency, including aggregate company views.

Document capabilities are passed separately: view, upload, archive and expiry
update. No action derives from the owner label/global roles. Reads can use the
record agency in aggregate mode; mutations require an explicitly selected matching
agency. View/upload/archive grants are independent. Upload-only users can submit
without reading existing metadata or previewing the response. Expiry update requires
customer.update. Dates refreshed after update do not reload private file bytes.

ClientDocumentsComponent now fails closed if a scoped parent supplies no policy;
legacy no-workspace/no-policy behavior is preserved. Hidden controls also guard
their action methods. Policy/identity/workspace changes cancel callbacks and revoke
private Blob URLs. Scope change removes the detail before new data is loaded.
Scoped archive wording/confirmation uses en/fr/ar labels; original files retain the
backend's existing history/retention semantics. No frontend physical-file deletion.

Evidence: customer-detail-final-ui.xml/log/exit (focused customer/gallery/parent/root
and document checks). Earlier21 and45 cases overlap. Last production build3.33;
this increment is compiled in focused browser bundles. No full backend regression,
API restart, migration/deploy or preview server. Full customer edit/create/merge,
debt workflows and other V3 destinations remain separate subsequent work.
