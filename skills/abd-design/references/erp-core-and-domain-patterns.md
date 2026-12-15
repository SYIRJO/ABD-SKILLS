# ERP Core & Transactional Domain Engineering Patterns (`erp` Mode)

Production reference for financial, inventory, procurement, sales, manufacturing, and multi-entity workflows. Apply these patterns whether building a full ERP or adding invoicing, wallets, stock, or approvals to a B2B SaaS platform.

---

## 1. Immutable Double-Entry General Ledger (GL)

Never track financial balances via a standalone mutable `accounts.balance` column. Every monetary event posts a balanced **Journal Entry** where $\sum \text{Debits} = \sum \text{Credits}$ in the company's functional currency.

### Reference PostgreSQL Schema & Zero-Sum Enforcement

```sql
CREATE TABLE journal_entries (
  id                UUID PRIMARY KEY, -- UUIDv7
  tenant_id         UUID NOT NULL,
  company_id        UUID NOT NULL,
  fiscal_period_id  UUID NOT NULL,
  document_number   TEXT UNIQUE,      -- Assigned atomically ONLY when status -> 'POSTED'
  status            TEXT NOT NULL CHECK (status IN ('DRAFT', 'POSTED', 'REVERSED')),
  posting_date      DATE NOT NULL,
  source_module     TEXT NOT NULL,    -- e.g. 'SALES_O2C', 'PROCUREMENT_P2P', 'INVENTORY_WMS', 'MANUAL_JV'
  source_doc_id     UUID NOT NULL,
  reversal_of_id    UUID REFERENCES journal_entries(id),
  created_by        UUID NOT NULL,
  posted_by         UUID,
  posted_at         TIMESTAMPTZ,
  CONSTRAINT chk_posted_meta CHECK (status = 'DRAFT' OR (posted_by IS NOT NULL AND posted_at IS NOT NULL AND document_number IS NOT NULL))
);

CREATE TABLE journal_lines (
  id                UUID PRIMARY KEY,
  tenant_id         UUID NOT NULL,
  journal_entry_id  UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  line_no           INT  NOT NULL,
  account_id        UUID NOT NULL REFERENCES chart_of_accounts(id),
  cost_center_id    UUID,
  party_type        TEXT CHECK (party_type IN ('CUSTOMER', 'VENDOR', 'EMPLOYEE')),
  party_id          UUID,
  -- Transaction currency figures
  tx_currency       CHAR(3) NOT NULL,
  tx_amount_minor   BIGINT  NOT NULL CHECK (tx_amount_minor >= 0),
  fx_rate           NUMERIC(18, 8) NOT NULL CHECK (fx_rate > 0),
  -- Functional (company base) currency figures — exactly one side > 0
  debit_minor       BIGINT  NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor      BIGINT  NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  CONSTRAINT chk_one_sided_line CHECK (
    (debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0)
  ),
  UNIQUE (journal_entry_id, line_no)
);

CREATE INDEX idx_jlines_tenant_acct_entry ON journal_lines (tenant_id, account_id, journal_entry_id);
```

### Mandatory Database-Level Ledger Guards
1. **Deferred Balance Constraint Trigger (fires at `COMMIT`):** Whenever a `journal_entries` row has `status IN ('POSTED', 'REVERSED')`, assert `COUNT(lines) >= 2` and `SUM(debit_minor) = SUM(credit_minor)` across its `journal_lines`; raise an exception if unbalanced by even `1` minor unit.
2. **Immutability Trigger:** Block `DELETE` on `journal_entries` / `journal_lines` when `status <> 'DRAFT'`, and block `UPDATE` on any financial column once `POSTED` (the only permitted post-transition change is marking `status = 'REVERSED'` when linked by a newly posted contra-entry `reversal_of_id`).
3. **Sub-Ledger Reconciliation Rule:** Accounts Receivable (AR), Accounts Payable (AP), and Inventory Valuation control accounts in the GL must **never** accept direct manual journal lines unless flagged as explicit audit adjustments—every operational line carries `(party_type, party_id)` or `source_doc_id` so sub-ledger aging always equals the GL control account balance to the cent.

---

## 2. Document Lifecycle, Snapshotting & Gapless Numbering

All commercial and operational documents (Sales Orders, Invoices, Credit Notes, Purchase Orders, Goods Receipts, Payment Runs) follow a deterministic state machine:

```text
                ┌──(Cancel/Void: zero ledger impact)──▶ [ VOIDED ]
                │
[ DRAFT ] ──▶ [ SUBMITTED ] ──(SoD + ABAC Approval)──▶ [ APPROVED ] ──(Atomic Post Tx)──▶ [ POSTED ]
                │                                                                             │
                └──(Reject with reason)──▶ [ DRAFT ]           (Compensating Contra-Doc) ◀────┘
                                                                        │
                                                                        ▼
                                                        [ REVERSED ] + New Contra Document
```

### Three Rules Engineers Routinely Miss
1. **Master-Data Snapshotting at `POSTED`:** Master data changes over time (customers relocate or change legal names, tax VAT rates change from `15%` to `17%`, product names/UoMs get edited). At the moment a document transitions to `POSTED`, **copy** immutable snapshot fields (`party_legal_name_snapshot`, `party_tax_id_snapshot`, `billing_address_snapshot`, `item_sku_snapshot`, `item_name_snapshot`, `uom_factor_snapshot`, `tax_rate_snapshot`) directly onto the document header/lines. Never join live master tables to render historical legal invoices.
2. **Gapless Legal Document Sequences:** Tax authorities (e-invoicing, VAT audits) forbid gaps in posted invoice numbers (`INV-2026-0001`, `0002`, `0003`). **Never** consume sequence numbers on `DRAFT` (abandoned drafts create illegal gaps) and never use standard Postgres `SERIAL` (rolled-back transactions burn numbers). Allocate the sequence number **inside the atomic `POSTED` transaction** by locking a row in `document_sequences(tenant_id, company_id, fiscal_year, doc_type)`:
   ```sql
   UPDATE document_sequences
      SET last_value = last_value + 1
    WHERE tenant_id = $1 AND company_id = $2 AND fiscal_year = $3 AND doc_type = 'SALES_INVOICE'
   RETURNING prefix || '-' || fiscal_year || '-' || LPAD(last_value::text, 6, '0');
   ```
3. **3-Way Match in Procure-to-Pay:** Before auto-approving a Vendor Bill for payment, programmatically match quantities and unit prices across `Purchase Order (PO)` <-> `Goods Receipt Note (GRN)` <-> `Vendor Invoice` within configured tolerance bands (`qty_variance <= 0%`, `price_variance <= 1%`), routing exceptions to an approval hold queue.

---

## 3. Fiscal Period Locking & Multi-Company / Intercompany

- **Period States:** Every `(tenant_id, company_id, year, month)` fiscal period is `OPEN`, `SOFT_CLOSED` (restricted strictly to `FINANCE_CONTROLLER` closing adjustments), or `HARD_CLOSED` (`CLOSED`).
- **Posting Date Guard:** Evaluate `posting_date` (not `created_at` wall-clock time!) against the target company's fiscal period inside the transaction before writing any GL or Inventory valuation entry. If a late vendor invoice arrives for a `HARD_CLOSED` month, retain the original `invoice_date` for tax/aging reference while assigning `posting_date` to the first day of the earliest `OPEN` period.
- **Intercompany Equilibrium:** When Company A pays an expense or transfers stock on behalf of sister Company B, post a single orchestrated **Intercompany Transaction** generating balanced `Intercompany Receivable (Due From B)` on Company A's books and `Intercompany Payable (Due To A)` on Company B's books—eliminating month-end consolidation drift.

---

## 4. Multi-Currency & FX Rounding Absorption

1. **Three Currencies Per Group ERP:**
   - **Transaction Currency (`tx_currency`):** Currency on the invoice/PO (e.g., `EUR`).
   - **Functional Currency (`base_currency`):** Legal entity's statutory accounting currency (e.g., `SAR` or `USD`).
   - **Reporting Currency:** Parent holding group consolidation currency.
2. **Line-vs-Header FX Rounding Trap:** Converting 15 invoice lines (`tx_amount * fx_rate`, rounded to minor units) and summing them frequently differs by `±1` to `±3` minor units (`$0.01–$0.03`) from converting the invoice header total directly.
   - **Rule:** Define one deterministic policy (convert line-by-line in functional currency, compute functional header as sum of functional lines, OR route the residual `header_functional - sum(lines_functional)` automatically to a dedicated `FX_ROUNDING_DIFFERENCE` GL account capped at `<= N_lines * 1 minor unit`) so $\sum \text{Dr} = \sum \text{Cr}$ holds without human spreadsheet hacks.
3. **Realized vs. Unrealized FX:** Lock the historical spot rate at invoice posting. On payment settlement at a new spot rate, post the delta automatically to **Realized FX Gain/Loss**. At month-end close, run revaluation on open foreign-currency AR/AP/Bank balances into **Unrealized FX Gain/Loss** with an automatic next-period day-1 reversing entry.

---

## 5. Inventory Ledger, ATP Reservations, UoM & Costing (FIFO / WAC)

Treat physical stock with the same append-only discipline as accounting money:

1. **Three Distinct Quantities Per `(company_id, warehouse_id, item_id)`:**
   - **`qty_on_hand`:** Sum of posted rows in append-only `inventory_movements` (materialized in `stock_balances` for $O(1)$ reads).
   - **`qty_reserved`:** Sum of `ACTIVE` rows in `stock_reservations` (logical holds for confirmed Sales Orders or Work Orders—not yet shipped).
   - **`qty_available` (Available-to-Promise / ATP):** `qty_on_hand - qty_reserved`.
2. **Atomic Reservation Without Overselling:**
   - Lock the `(tenant_id, warehouse_id, item_id)` row in `stock_balances` via `SELECT ... FOR UPDATE` (always sort multi-item carts by `item_id ASC` first so two concurrent orders locking `[Item A, Item B]` and `[Item B, Item A]` **never deadlock!**).
   - Assert `qty_on_hand - qty_reserved >= requested_base_qty`, insert `stock_reservations` (with optional `expires_at` TTL for unpaid checkouts), and increment `stock_balances.qty_reserved` in the same transaction.
   - On physical shipment (`Delivery Note POSTED`), consume the reservation and append a negative movement row to `inventory_movements`.
3. **Base Unit of Measure (UoM) Normalization:** If an item is bought in `Pallet (1,000 pcs)`, stocked in `Box (20 pcs)`, and sold in `Piece (1 pc)`, store **every** `inventory_movements` and `stock_balances` quantity in the atomic **Base UoM (`Piece`)** using `NUMERIC(19, 6)`, while recording the display `entered_uom` + `entered_qty` + `uom_conversion_factor_snapshot` on the document line.
4. **Inventory Valuation & COGS (`FIFO` vs `Moving Weighted Average`):**
   - **Moving Weighted Average (WAC):** On every positive purchase receipt, recalculate `new_unit_cost = (current_qty * current_unit_cost + receipt_qty * landed_unit_cost) / (current_qty + receipt_qty)`. Shipments credit `Inventory Asset` and debit `COGS` at `current_unit_cost`.
   - **FIFO Cost Layers:** Insert an `inventory_cost_layers(item_id, warehouse_id, qty_remaining, unit_cost, received_at)` row on every receipt; shipments consume oldest layers (`ORDER BY received_at ASC, id ASC FOR UPDATE`) and sum exact layer costs into `COGS`.

---

## 6. Segregation of Duties (SoD) & Dimensional ABAC

Static `role = 'ACCOUNTANT'` checks are insufficient in enterprise and ERP software. Combine **RBAC + Dimensional ABAC + Maker-Checker SoD**:

- **Dimensional ABAC Policy:** Evaluate `allow(Actor, Action, Resource)` across organizational dimensions:
  - `Actor.authorized_companies` $\ni$ `Resource.company_id`
  - `Actor.authorized_branches` $\ni$ `Resource.branch_id` (or warehouse/department)
  - `Resource.total_amount_minor <= Actor.approval_limit_minor`
- **Mandatory SoD Conflict Matrix (Enforce Server-Side):**

| Sensitive Workflow | Maker / Initiator | Prohibited Same-Actor Action (Must Be Distinct Principal) |
|---|---|---|
| **Vendor Onboarding & Payout** | Creates or edits Vendor bank account / master record | Approves AP Vendor Bill or releases Bank Payment Run |
| **Procure-to-Pay** | Submits/approves Purchase Order | Records Goods Receipt (`GRN`) or approves unmatched Vendor Bill |
| **Manual GL Journal Voucher** | Drafts/submits manual `journal_entry` | Approves/posts that `journal_entry` (`created_by <> posted_by`) |
| **Inventory Write-Off / Cycle Count** | Counts physical warehouse stock variance | Approves stock write-off valuation adjustment |

---

## 7. Extensibility Without Collapse: Hybrid `JSONB` vs. EAV & Temporal Master Data

### Custom Fields: Ban EAV, Use Validated Hybrid `JSONB`
Never build `entity_attributes` + `entity_values` (EAV) tables—reconstructing a 100-line Sales Order across 12 custom fields turns simple list views into 12-way self-join disasters.
- Keep standard domain attributes as typed relational columns.
- Add `custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb` to extensible tables, paired with `tenant_field_definitions(tenant_id, entity_type, field_key, json_schema, is_indexed)`.
- Validate `custom_fields` against the tenant's compiled JSON Schema on every write, use a `GIN` index (`jsonb_path_ops`) for ad-hoc equality filters, and create targeted B-tree expression indexes for high-frequency range/sort custom keys.

### Temporal "As-Of" Master Data (Price Lists, Tax Rates, BOMs)
Never overwrite tax percentages or contract price tiers in-place. Model effective date ranges natively with PostgreSQL exclusion constraints so overlapping active rules are impossible:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE tax_rate_schedules (
  id          UUID PRIMARY KEY,
  tenant_id   UUID NOT NULL,
  tax_code_id UUID NOT NULL REFERENCES tax_codes(id),
  rate_pct    NUMERIC(7, 4) NOT NULL CHECK (rate_pct >= 0),
  effective   DATERANGE NOT NULL, -- e.g. '[2026-01-01, 2027-01-01)'
  EXCLUDE USING gist (tenant_id WITH =, tax_code_id WITH =, effective WITH &&)
);

-- Exact "As-Of" lookup on document transaction_date:
-- SELECT rate_pct FROM tax_rate_schedules
--  WHERE tenant_id = $1 AND tax_code_id = $2 AND effective @> $3::date;
```
