# Fresh account entry bootstrap (3.32)

WorkspaceEntryService verifies /auth/me before deciding legacy, tenant, platform,
forced-password, no-access or error mode. Only explicit server boolean flags can
select legacy mode. Cached global roles/user/bureau IDs are not entry authority.
Self response requires a positive user ID, valid role array and all three flags.
Portal-only users cannot enter the staff workspace; forced change precedes platform
or company discovery. A platform administrator does not acquire tenant membership.

Concurrent entry consumers share one request. Identity change cancels old self and
workspace discovery requests and clears selection. Login emits identity change only
after replacing credentials; logout emits after clearing them. Token refresh keeps
the identity generation and workspace selection. An unavailable/malformed self API
fails closed; explicit invalidation allows retry or password-completion recheck.

This increment adds the verified bootstrap and identity lifecycle, not live routing
or global tenant transport. Existing legacy guards/shell have not yet been switched.
Next increment connects the entry gate and company/agency chooser to real routes,
clears old branding/views, and uses per-agency server permission responses for UI.
No deployment, API restart, backend migration or full regression.

Evidence: /workspace/phase-2-logs/workspace-entry-ui.{xml,log,exit}, focused Chrome
entry/context/refresh lifecycle cases. Assertions are not counted by this reporter.
