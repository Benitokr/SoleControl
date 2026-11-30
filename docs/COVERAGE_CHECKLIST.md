# SoleControl — Footwear Retail ERP Coverage & Parity Checklist

> **Important Note on Reference Verification**: Live browser inspection of `https://demo.fortyv.in/` and `https://demo.fortyv.in/retail/login` is currently **pending** because Chrome DevTools MCP (`DevToolsActivePort`) is unavailable in this environment. Exact field-level and UI-layout parity with the reference deployment should be confirmed once live browser inspection is restored.

---

## 1. Portals & Role-Based Access

| Area | Role / Portal | Status in SoleControl | Verification |
| :--- | :--- | :--- | :--- |
| `/login` & `/retail/login` | Unified + Retail Login Alias | Implemented | Build verified; browser pending |
| `SUPER_ADMIN` | Full System & Multi-Portal Access | Implemented & RBAC Enforced | Isolated PGlite E2E passed |
| `ADMINISTRATOR` | Admin Portal (Users, Roles, Company, Config) | Role + Permissions + Portal Badge | Role seeded; E2E UI pending |
| `MANAGEMENT` | Management Portal (Dashboards, Reports, Approvals) | Role + Permissions + Portal Badge | Role seeded; E2E UI pending |
| `SALES_EXECUTIVE` | Retail Portal (POS, Sales, Returns, Exchanges, Customers) | Implemented & RBAC Enforced | Isolated PGlite E2E passed |
| `ACCOUNTS_USER` | Accounts Portal (Accounting, Expenses, Capital, Bank/GST, Vendors) | Implemented & RBAC Enforced | Isolated PGlite E2E passed |
| `INVENTORY_USER` | Inventory Portal (Stock, Purchases, Racks, Barcodes, Transfers, Damage) | Implemented & RBAC Enforced | Isolated PGlite E2E passed |
| Route-Level Guards | `RequirePermission` + `AccessDeniedPage` + Filtered Quick Actions | Implemented | Build verified |

---

## 2. Operational Modules Coverage

| Module | Core Capabilities in SoleControl | Backend + DB | Frontend UI | Status / Pending Confirmation |
| :--- | :--- | :--- | :--- | :--- |
| **Dashboard** | Period KPIs, sales trend, category mix, rule-based insights, role-adaptive portal header | Real SQL/Prisma | `DashboardPage.tsx` | Confirm reference KPI cards vs `demo.fortyv.in` |
| **POS Billing** | Barcode/SKU scan, size picker, cart, offers, **DB-persisted hold bills** (`/sales/holds`), split payment, **DB-persisted EOD cash close** (`/sales/eod-close`), print | `sales/routes.ts` | `PosBillingPage.tsx` | Isolated PGlite E2E passed |
| **Sales, Returns & Exchanges** | Invoice list, enriched `GET /sales/:id`, partial/full returns with qty validation, **Size/Colour Exchange** with stock lock & price-diff journal, void invoice | `sales/routes.ts` | `SalesPage.tsx` | Isolated PGlite E2E passed |
| **Customers & CRM** | CRUD, strict phone/email/duplicate validation, purchase history (`GET /:id/history`), **Credit Collection** (`POST /:id/collect-payment`) | `customers/routes.ts` | `CustomersPage.tsx` | Isolated PGlite E2E passed |
| **Offers & Discounts** | Promo rules (`scopeId`, `validUntil`), active toggles, **Bill Offer Simulator** (`POST /offers/simulate`) | `offers/routes.ts` | `OffersPage.tsx` | Isolated PGlite E2E passed |
| **Master Data** | Brands, Categories, Articles, Sizes, Colours, Variants (SKU/barcode/MRP/cost) | `masters/routes.ts` | `MastersPage.tsx`, `ArticleNewPage.tsx` | Phase 5.7 verified |
| **Purchases** | Drafts, split bill view, Size × Colour matrix, landed cost allocation, finalize, inward, returns | `purchases/routes.ts` | `PurchasesPage.tsx`, `PurchaseNewPage.tsx` | Phase 5.3 / 5.7 verified |
| **Vendors** | CRUD, strict phone/email validation, payables balance, **Vendor Payment Posting** (`POST /accounting/payments` + balanced journal) | `vendors/routes.ts`, `accounting/routes.ts` | `VendorsPage.tsx` | Isolated PGlite E2E passed |
| **Inventory & Adjustments** | Stock balances, movement ledger, adjustments, stock audits | `inventory/routes.ts` | `InventoryPage.tsx` | Phase 5.2 / 5.7 verified |
| **Locations & Store Map** | Floor → Department → Rack → Shelf → Position tree, bulk generate, activation | `locations/routes.ts` | `LocationsPage.tsx` | Phase 5.2 / 5.7 verified |
| **Barcodes & Labels** | Queue, lookup, label designer WYSIWYG, print jobs | `barcodes/routes.ts` | `BarcodesPage.tsx` | Phase 5.2 / 5.7 verified |
| **Display Stock** | Allocate to display, return to warehouse | `display/routes.ts` | `DisplayStockPage.tsx` | Phase 5.4 / 5.7 verified |
| **Stock Transfers** | Draft, dispatch, receive, history | `transfers/routes.ts` | `TransfersPage.tsx` | Phase 5.4 / 5.7 verified |
| **Ageing & Clearance** | Age buckets, heatmap, clearance rules & recommendations | `ageing/routes.ts` | `AgeingPage.tsx` | Phase 5.5 / 5.7 verified |
| **Damaged Goods** | Record damage, inspect, write-off / repair outcomes | `damage/routes.ts` | `DamagedGoodsPage.tsx` | Phase 5.6 / 5.7 verified |
| **Accounting & Expenses** | COA, Day Book, Manual Journals, **Operating Expenses** (`GET/POST /accounting/expenses`) with balanced `POSTED` journals | `accounting/routes.ts` | `AccountingPage.tsx` | Expenses + journal E2E passed |
| **Capital & Withdrawals** | Capital injections & owner drawings with approval workflow & balanced journal posting | `capital/routes.ts` | `CapitalPage.tsx` | Isolated PGlite E2E passed |
| **Bank & GST** | Add bank account, **CSV Statement Import** (column mapping, preview, duplicate skip), statement reconciliation, Class A GST registers | `bank/routes.ts` | `BankGSTPage.tsx` | Isolated PGlite E2E passed |
| **Reports & Exports** | Date-filtered Sales, Stock Valuation, Ageing, Purchases, Expenses, Trial Balance, GST, Customer Dues + **CSV / XLSX / PDF** exports | `reports/routes.ts` | `ReportsPage.tsx` | Isolated PGlite E2E passed |
| **Settings, Users, Roles & Audit** | Company/Store config, settings, user management, permission matrix, audit logs, notifications | `company/`, `users/`, `roles/`, `audit/` | Respective pages | Confirm extra settings from `demo.fortyv.in` |

---

## 3. Known Gaps & Items Requiring Reference Confirmation

1. **Live Reference Parity (`demo.fortyv.in`)**: Verify exact navigation labels, dashboard widgets, report columns, and any specialized workflows (e.g., salesman commission/incentives, multi-branch stock request approvals, WhatsApp receipt triggers) once browser inspection is available.
2. **Live Browser UI Walkthrough**: Render and click-test all newly added React drawers (Return/Exchange, Expenses, CSV Statement Import, XLSX/PDF download triggers, Capital Approve) once Chrome DevTools MCP is available.
3. **Dev Multi-Role Demo Seed**: `prisma/seed.ts` seeds all 6 system roles + `superadmin@fortyv.local`; a dedicated demo-user seed script for local dev testing of all 6 portals can be added when needed (without hardcoding reference credentials).
