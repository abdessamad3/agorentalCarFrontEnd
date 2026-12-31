# V3 increment 3.24 — authenticated customer document bytes

Customer previews now fetch the protected WebP companion with Angular HttpClient,
including the normal JWT interceptor. The DOM receives only a temporary Blob URL;
it never fetches protected API URLs directly through img.src or window.open.
Downloads fetch original bytes with authentication and use a response-MIME-derived
extension, preserving the original base filename. Upload selection accepts HEIC
and HEIF in addition to the prior formats. A missing/denied/invalid display leaves
the document name and original download available without a public URL fallback.

PrivateDocumentService restricts byte requests to known server-relative customer,
expense and bank document endpoints at the configured API server. It validates
an optional explicit company/agency workspace and fails closed on invalid values.
The customer component applies the same headers to its list/upload/archive and
expiry update calls. Client/workspace input changes cancel pending operations,
clear old records and revoke previous preview URLs. Logout/destruction does the
same. Download URLs expire after consumption; replaced cards revoke old previews.
Wrong-parent display/original metadata never causes a request to another customer.
No cross-company image cache, stored JWT URL, public fallback or external media
provider is introduced.

Boundary: the component supports an explicit workspace input; the current legacy
customer-detail parent does not yet supply a V3 workspace selector. In that case
requests keep existing authentication behavior and the backend still enforces its
selected-workspace requirements. This is not a claim that the entire multi-company
frontend or expense/bank pages have been integrated. Existing legacy documents
without companions remain downloadable; no automatic preview backfill occurs.

Verification: 12 focused ChromeHeadless cases passed, zero failures/skips/browser
errors, plus TypeScript validation. Includes real HTTP interceptor JWT/scope headers,
Blob-only DOM, MIME-derived download, denied preview, tampered URLs, stale requests,
workspace/logout/destruction cleanup, card replacement and unsupported response
MIME. No full frontend/backend regression. Build result tracked in backend checkpoint.
Evidence: /workspace/phase-2-logs/private-documents-frontend.{log,xml,exit},
private-documents-frontend-types.log and private-documents-frontend-build.log.
No preview server, publication or deployment was started.
