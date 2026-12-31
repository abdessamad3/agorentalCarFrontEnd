# V3 increment3.31 — personal forced-password UI integration

The existing password-change page accepts scoped API message errors, cancels its
request/direction subscription on destruction and checks the authentication session
version before clearing a forced-change flag or navigating. A late prior-account
response cannot clear a newer account's flag; the old form is reset instead.
The request still contains only currentPassword/newPassword and needs no tenant
selection. Backend personal-password/mandatory-change gates are in backend3.31.

Verification:16 affected ChromeHeadless cases passed, exit0, no failures/skips/browser
errors:4 page cases and12 existing refresh/session lifecycle cases. TypeScript was
compiled in the browser bundle. No production build repetition, full regression,
API restart or deployment. Evidence: scoped-password-ui.{log,xml,exit} under
/workspace/phase-2-logs. CI=true avoids persistent Angular cache growth.
This does not implement email recovery, two-factor setup or the live workspace
switcher. Existing session-revocation policy is unchanged.
