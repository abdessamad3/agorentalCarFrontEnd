# V3 increment3.25 — restrict app session credentials to its API

The JWT interceptor now checks the configured API origin and path boundary before
reading, adding or refreshing application credentials. External media requests,
other ports and API lookalike paths retain their own caller-supplied headers but
receive no application JWT. Their401 responses no longer log out the app or start
its refresh flow. A configured separate API origin remains supported. Auth-route
matching uses the actual API pathname; an unrelated query mentioning /auth/login
cannot suppress authentication. Normal API inactivity handling is preserved.

Verification:19 affected ChromeHeadless cases passed, exit0, no failures/skips/browser
errors:6 boundary cases,12 protected-document component cases and1 auth-service
case. The earlier expected activity count was too strict because HttpClient emits
both sent and response events; the test now verifies activity occurred rather than
changing established production event behavior. Another attempt could not launch
Chrome because build caches filled the cloud disk; only generated Angular cache
was removed and CI=true disabled its persistent recreation for the successful run.
No database, uploads, backups, user browser profile or Docker volume was removed.
No full regression or deployment.3.24's production build remains the last build;
this interceptor change was compiled and verified in the affected browser bundle.
Evidence: /workspace/phase-2-logs/jwt-api-boundary.{log,xml,exit}; prior failed runs
retained as jwt-api-boundary-before-assertion-fix.* and jwt-api-boundary-disk-full.*.
