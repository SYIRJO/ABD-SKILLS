# 06. Business-Logic Invariants (money, stock, approvals, offline)

Scanners and injection checklists miss these. Each row: find every write path for the invariant, then test the weakest one. One test per confirmed gap.

## Method
1. List the invariants (price floor, stock never negative, one document per request, balance changes need permission X, closed period).
2. For each, grep **every** writer: web, portal, mobile API, device/POS API, offline sync, import, edit, reversal, approval apply.
3. Compare the guards side by side. The path with fewer checks is the finding.

## Cases
| Case | Probe | Invariant |
|---|---|---|
| Client-posted price on an "exempt" branch (walk-in, cash, guest) | Post a tiny price for the default customer | Exemption from credit/approval rules is not exemption from list price |
| Web path weaker than app/API path | Replay the app's rejected payload on the web form | Guard lives in the shared service, not in one channel |
| Guard keyed to one document type (`reference_type === 'sales_invoice'`) | Create the same stock/cash effect via voucher, transfer, adjustment, BOM | Guard keys on the effect (balance decreases), not the document name |
| Transfer out of an empty source | Transfer 1000 with 10 available | Destination cannot receive what the source lacks |
| Weaker-permission screen reaches a privileged write (till close, sheet, import) | Holder of `create` only sets a balance | Permission follows the write, not the screen |
| Backdated close/adjust | Past date with a counted amount | Never compare historic count with current balance |
| Treasury/warehouse/branch id from the request | Submit another branch's id on create and update | Server re-scopes every id, including fallbacks and defaults (`?? 1`) |
| Client sends an extra or server-owned field | Device payload with `cashier_id`, `status`, settlement totals | Strip or recompute; never trust, never hard-fail a whole offline queue on it |
| Exception class too wide (`RuntimeException` includes `PDOException`) | Force a DB error during sync | Infrastructure errors retry; only business refusals are held/rejected |
| Rejected item blocks an offline queue | Reviewer rejects one held document | Device gets a terminal answer and continues; learns the decision |
| Edit keeps old approval | Edit an approved leave, order, discount | Material change resets approval |
| Double conversion / double settle / double reversal | Run twice, and concurrently | `FOR UPDATE` plus status check inside the transaction |
| Reversal omits a component | Reverse payroll, return, invoice | Every posted line has a reversing line |
| Refund source differs from paying shift/custody | Refund an old invoice on a new shift | Cash leaves the drawer that is recorded |
| File removed before DB commit | Fail the update after unlink | Delete files after commit |
| Negative or zero master data and counts | BVA on price, counted cash, quantity, opening balance | Reject on server, not by `min=` in HTML |
| Role guard by fixed id (`role_id === 1`) | Assign the real admin role whose id differs | Guard by role name/capability, at every assign path |
| Editing a linked account (salesman, employee, customer) | Holder of the child-record permission resets the linked manager's password | Account changes obey the account policy, whatever screen |
| Module permission read as admin (`users.approve` implies `isAdmin`) | Grant only that permission, open admin paths | Admin comes from role only |
| Server strips nothing the client adds | Send one real client payload end to end, per event type | Contract test uses the client's actual body |
