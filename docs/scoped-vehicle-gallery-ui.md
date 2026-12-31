#3.34 — Scoped vehicle detail and private gallery UI

A fleet row now opens a basic vehicle detail/gallery in the live workspace. Both
requests use the row's explicit company/agency, including from aggregate lists.
The vehicle response must match the requested ID and agency. The public legacy
vehicle image field is never used for this private gallery; old image migration,
main image selection and archive controls remain separate pending work.

Gallery list uses bounded20-row server pagination. Every image ID, vehicle/company,
original URL and optional WebP display URL is validated before requesting bytes.
Images captured under a previous agency in the same company remain viewable under
the vehicle's current agency permissions; captured agency allocation is not rewritten.
PrivateDocumentService now permits only the known fleet original/display endpoints
in addition to its existing customer/expense/bank endpoints. Authenticated HttpClient
fetches bytes; previews use local Blob URLs. Original downloads preserve the actual
recorded MIME-derived extension, including HEIC/HEIF. Mismatched original byte MIME
cannot trigger a download. No external URL, public fallback or direct API image src.

Uploads require an explicitly selected matching agency and both vehicle.view and
vehicle.image_upload. A company owner label does not infer a grant. File notes are
optional. Retrying the same file/note retains the same request key in this view;
a successful upload reloads the authoritative gallery. New file/note is a separate
command. The backend remains responsible for fresh authorization, idempotency,
limits and transaction/file cleanup. Cancelling HTTP does not promise to undo an
already committed server operation. Cross-reload pending-command recovery and full
company storage quota enforcement are not claimed here.

Company/agency/input changes and destruction cancel pending detail, preview,
download and upload callbacks, clear forms and revoke every tracked Blob URL/timer.
Parent list changes remove the detail component immediately. Labels use existing
en/fr/ar translations; colors inherit the design tokens; responsive gallery layout.

Evidence: vehicle-gallery-final-ui.xml/log/exit (focused gallery, parent/root and
private customer document cases); earlier20 affected checks overlap. Latest full
production frontend build remains3.33, successful. No backend full regression,
production migration, API restart/deploy or preview server.
