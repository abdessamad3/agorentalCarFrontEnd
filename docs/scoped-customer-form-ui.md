#3.37 — Selected-agency customer creation and profile editing

The live workspace now offers creation with customer.create in an explicitly
selected agency. An optional create-only grant works without fetching a denied
customer list/profile. With customer.view the successful returned ID opens its
checked detail and refreshes the list. Editing is available only with customer.update
in the customer's selected matching agency. Owner labels do not imply permissions.

Name is the only required default field. Name/first name/phone are visible first;
remaining supported identity/contact/date/address fields are optional under Additional
information. Existing en/fr/ar labels, schema lengths and native date fields; fields
are trimmed before validation. Invalid optional fields become visible rather than
remaining hidden in a collapsed section. Dynamic admin field visibility/required
configuration is not claimed complete by this default form increment.

Payload keys are a fixed allowlist shared with the existing backend writer contract.
The server owns company/agency/creator. Creation sends populated fields only; editing
sends changed fields only and explicit optional clears as null. Financial/unknown
DTO fields never enter the payload. Unchanged profiles do not send another write.
No automatic merge or resubmission on duplicate/conflict. IDs must be positive valid
integers before success navigation. There is no exactly-once/cross-reload create claim:
a cancelled HTTP request does not undo a backend commit; ambiguous create responses
must be reviewed rather than interpreted as proof that no customer was created.

Context/input changes and destruction cancel pending callbacks and clear the form;
late responses cannot publish a previous agency's result. The backend still performs
fresh locked authorization, identity uniqueness checks and atomic audit history.

Evidence: customer-form-final-ui.xml/log/exit; earlier35/51 overlap. Production
frontend build customer-form-production-build.log/.exit. No backend full regression,
production migration, API restart/deploy or preview server.
