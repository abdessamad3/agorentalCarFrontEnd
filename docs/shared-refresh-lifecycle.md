# V3 increment3.28 — shared refresh lifecycle across view/session changes

Concurrent reactive/proactive refresh callers share the actual credential-rotation
result. Cancelling a page or private-file request stops its business retry without
abandoning an already-started rotation. It can finish for the same active session
and releases refresh state independently of the cancelled subscriber.

Login/logout advance an authentication generation. A late old rotation cannot
restore logged-out credentials, overwrite a newer login, reset its active refresh
or retry old work using that newer account. Captured credentials are checked again
before requesting/saving; retained completed observables cannot replay old rotated
credentials. Failed jobs release before notifying consumers, allowing synchronous
retry to own a separate job. Queued callers share failures rather than reissuing
business requests with expired credentials.

JWT handling distinguishes rotation failures from business retry failures. A403
after successful rotation leaves the authenticated session intact. Stale-session
errors do not log out a newer account; one shared failure cannot trigger repeated
logout attempts. Refresh responses must include both nonempty tokens before either
is stored. A new login without optional refresh/user fields clears previous values
instead of mixing identities. Proactive timers use the same shared lifecycle.

Verification:38 affected ChromeHeadless cases passed, exit0, no failures/skips/browser
errors:12 refresh lifecycle cases,6 JWT API-boundary cases,12 protected-document
component cases,7 workspace-context cases and1 basic auth-service case. Initial33
cases also passed; final38 is the complete qualifying report, not33+38 new tests.
TypeScript compiled in the affected browser bundle. No production build repetition,
full regression, backend DB change, deployment or new background scheduler.
Evidence: auth-refresh-lifecycle.{log,xml,exit}; initial overlapping run saved as
auth-refresh-lifecycle-initial.* under /workspace/phase-2-logs. CI=true avoids
persistent Angular cache growth. Workspace shell/transport integration remains next.
