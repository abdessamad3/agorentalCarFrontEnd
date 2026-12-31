# V3 increment3.27 — verified workspace discovery/state foundation

WorkspaceContextService calls the existing self-only workspace directory and
agency/access endpoints. One listed company is entered directly; multiple
companies require an explicit choice. One permitted agency fetches fresh authority
automatically; multiple agencies initially support company-wide read scope with
no implicit agency mutation authority. Creating an operation can requireAgency
when obtaining headers. allows() uses only exact server-returned permissions,
never the owner label, legacy JWT staff roles or a local bureau preference.

Selecting another company clears agency/authority immediately and cancels pending
requests. Changing agency cancels old access reads; aggregate scope clears agency
rights. Logout/destruction reset the entire context. Unknown selection IDs,
duplicate/invalid directory entries, mismatched access scopes, wildcard permissions
and request failures cannot produce usable headers. No previous-company/legacy
bureau fallback, local cached authority or arbitrary company creation is added.

This increment is the tested client/service foundation, not a live shell switcher.
It is not yet attached to app startup, the header, global request headers or route
permission guards. Those integrations must coordinate removal of previous-company
screen data and private Blob URLs before publishing a new selection. Platform
administration remains separate from this self-only tenant directory. Existing
legacy CompanyService and screens are unchanged by this service until integration.

Verification:7 focused ChromeHeadless cases passed, exit0, no failures/skips/browser
errors; compiled TypeScript in the browser bundle. No full regression or production
build was repeated (last successful production UI build3.24). CI=true prevents
persistent Angular cache growth. Evidence: workspace-context-frontend.{log,xml,exit}
under /workspace/phase-2-logs. No deployment, DB change or API restart.
