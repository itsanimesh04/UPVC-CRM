# Sill handoff · 18 December 2026

**Phase 4 is ready for local trials with configurable sample data.** Read `AGENTS.md` first. Continue the existing app in `E:\project\WinQuoter`. No Git metadata was present at handoff. Preserve local work and the original recording.

## Start here

Use PowerShell in the project root. Node 22.13 and npm 10.9 were used. Dependencies and `package-lock.json` are present. Run `npm.cmd ci` only if a clean install is needed.

[The demo](http://127.0.0.1:5173/) responded from the host at handoff. If unavailable, run the first command in a separate terminal and leave it running. Use the same browser, host and port to recover saved quotes.

```powershell
npm.cmd run dev -- --port 5173 --strictPort
npm.cmd run build
npm.cmd test
npm.cmd run test:e2e -- --workers=2
```

Build includes strict type checking. Playwright uses installed Chrome and reuses the server or starts one. If the sandbox cannot reach the port, verify from the host before starting a second server. Previously Vite reported ready inside the sandbox while Chrome timed out. Running Vite and Playwright on the host with approval worked. Bind to loopback only.

## Phase 4 trial

1. **Fabrication** — Set a profile to metres, kilograms or pieces in **Catalog → Components**. The unit switch clears the old rates across lists. Enter new rates and, for frame or sash profiles, optionally require a compatible insert. In the designer, **Components** can override reinforcement for one side or the opening. Required pairings take precedence. **Fabrication rules** controls frame trim, sash overlap, per-side glass clearance and slider rail counts. Rail costs start at zero because the sample frame rate includes them.
2. **Report center** — Use **Reports & print** from the editor or gallery. A gallery selection starts a filtered report. Search by code, name, floor or room and use **Only matches**. Unchecking all designs disables export and print. The selected designs retain their original selling amounts. Fixed charges and discounts are allocated proportionally in paise, so separate extracts add back to the job. Use the browser print dialog for PDF.
3. **Quotation** — Choose **Report settings** to set the company, a local raster logo up to 100 KB, contact, validity, area unit, site, payment terms and signer. Apply and **Save quote** to persist changes. Copy settings from another saved quote without copying the installation site. Only prices for the customer appear here.
4. **Elevations** — Review each room's dimensioned SVG, opening and panel sizes, glass, movement and track or door plan. The schedule and the designer use the same geometry.
5. **Costing and purchases** — **Cost analysis** shows costs, margin and sales. **Purchase list** consolidates material needs by part before wastage or stock rounding. Both are internal. Each offers a CSV spreadsheet export. Missing rates keep estimates provisional.
6. **Production** — Print the cut, hardware, glass and assembly schedules or export CSV without rates. Lengths are per cut. Counts and weights already include the order quantity. Legacy quotes need a current catalog for detailed cuts.
7. **Installation and labels** — Check off work by floor, room and design, then save the quote. One task covers all units of that design. **Labels & QR** generates one label per physical unit, two or three across, in batches of up to 60. The QR contains a reference, item ID and dimensions in mm. No server lookup is needed.

TODO: confirm actual profile compatibility, deduction tables, pricing units, installation sign-off practice, printable templates and label stock with a fabricator. The sample cut list does not optimize stock lengths.

## Catalog and pricing trial

1. **Catalog** — Edit a part or use **New part** to copy one. Set its role, unique code, compatible series, physical properties and INR rate. **Brands & systems** links manufacturers to product types. **Price lists** duplicates a list and sets the default for future quotes. The starting data has 37 components, two manufacturers, six series and two lists.
2. **Components** — In Design choose **Components → Manufacturer → Ridge Metalworks**, then **Frame → Deep track**. Change one side or every outer side. Select a sash in the preview for edge, panel or opening scope. Try **Box insert**, **8 mm solar grey**, **Inset latch** and a handle finish. Apply once, undo and redo. Each opening has its own selections.
3. **Fabrication rules** — Under Catalog set reinforcement trim, sealant coverage, frame reinforcement and shared dividers. With sharing on, the adjacent openings use half the divider face on each side. The takeoff counts each divider once along its centre line and charges assembly once per design unit. With sharing off, every opening gets its own frame and assembly. Glass beads, interlocks, seals, rollers, screws and consumables follow illustrative rules.
4. **Pricing** — Load a master list or edit rates on this draft. Blank means missing, zero means free. Apply wastage to materials excluding finish and assembly. Add labor, transport and installation once per quote. Choose markup or target margin before discount, then apply discount and sample tax. Each stage rounds to paise.
5. **Bill of materials** — Search by part name, code, opening or cut. Check individual lengths, piece counts, weights, units, rates, amounts and category subtotals. **View breakdown → All materials** combines items. **Export CSV** retains each cut and the associated item code. Incomplete drafts show a save warning and partial totals.
6. **Costing** — Review internal job costs, profit and margin after discount, excluding tax. Missing rates leave profit and margin pending. **Reports & print** allocates selling prices across items, then shows discount, tax and the final total. Internal costs and markup stay out of the report.

**Saved quotes** — Catalog changes affect future quotes. Each new quote snapshots its definitions and selected list. **Save & apply to quote** also recalculates this draft in one undoable edit. Save the quote separately to persist it. Older v1 quotes retain their original calculation until explicitly upgraded via **Catalog → Save & apply to quote** or **Pricing → Load list → Apply rates**. A library copy uses the destination catalog. Incompatible selections fall back to the corresponding base part and impossible geometry blocks copying.

## Dashboard and designer

- **Quick tour** — Open **Project gallery → Design library**, select **EX01 · Courtyard entrance**, click **Add to project** and edit its card. Pick opening A2 to inspect the tinted three-panel slider with mesh. A1 is a fixed transom and A3 is a right-hinged door. The demo leaves saved quotes untouched until **Save quote**.
- **Project dashboard** — The demo treats one quote as one project. Click the quote name to set Draft, Quoted, Won or Lost. Use **Quotes** to search, filter and sort saved projects. **Project gallery** provides thumbnails, quantities, rates, totals, ordering, batch copying, finish changes and deletion with undo. Library copies get new IDs, unique codes and the current project’s rates.
- **Advanced designer** — Use **Add design** in the gallery for a blank frame. Choose **Vertical** or **Horizontal** in the designer to divide the active opening. Select another opening directly or with the A1/A2 selector. Click a divider to reposition or merge it. Merging keeps the top-left settings. **Templates** offers fixed glazing, a hinged door and two to seven slider panels with optional mesh. Use the inspector for glass and handles per opening. Select a sash for one edge, one panel or the entire opening. Finish and quantity apply to the whole item.

- Fresh browser storage opens Maple Residence, QT-0042. Try **Customers → New customer → Save customer → New quote** and choose the first item. Mix two-track sliders, fixed windows and hinged doors. Use the item menu to edit the name, code, floor and notes or to duplicate and remove items. Keep at least one item.
- **Draw frame** resizes the current rectangle in 100 mm steps. Enter precise dimensions there, on the SVG or in the inspector. Try `8f` × `7f` for 2438 × 2134 mm. **System** changes the product while retaining dimensions. Select rails for scoped profile edits. Check the track layout or door swing, then undo and redo.
- **3D** loads Three.js on demand. Drag or use the arrow keys to rotate, click parts to edit, and adjust **Opening** for a slider or door. The camera and opening position do not change the quote. If WebGL 2 is unavailable, keep working in **Design**.
- **Save quote** persists edits. Reload, open another quote, then reopen the saved one from **Quotes**. Use **Reports & print → Print quotation** for the A4 report or Save as PDF. The report stays marked as a demo. Use fictional data only.

## Code map

| Location | Responsibility |
| --- | --- |
| `src/App.tsx`, `src/index.css`, `src/components/` | Shell, dialogs, responsive layout, Tailwind and shadcn/ui |
| `src/store.ts` | Zustand, undo/redo and localStorage. Preserve `sill.demo.workspace` (v1) and `sill.demo.selection`. Old slider records load with defaults for new fields and rates. |
| `src/domain/` | Zod schemas, recursive divisions in `layout.ts`, shared panel geometry in mm and decimal.js pricing. Round item lines before scaling by quantity once. |
| `src/domain/stock.ts`, `src/domain/fabrication.ts`, `src/domain/pricing.ts` | Catalog snapshots, part compatibility and geometry, per-opening cuts, job costs, profit and allocation to customer lines |
| `src/domain/formulas.ts`, `src/domain/catalogOps.ts`, `src/domain/cutting.ts` | Safe decimal formula parser/evaluator, CSV/JSON catalog import & bulk edit, 1D linear stock cutting optimizer (FFD/BFD) |
| `src/domain/business.ts`, `src/domain/workflow.ts` | Organization business defaults, role permission matrix, immutable quote revisions, approvals, diffs and production orders |
| `src/domain/paper.ts`, `src/features/reports/` | Report settings, saved installation progress, selection and price allocation, print schedules, cutting optimization, CSVs and QR labels |
| `src/features/catalog/` | Catalog, reusable price lists, illustrated components, fabrication rules, formulas and CSV/bulk operations |
| `src/features/designer/` | FrameSketch, LayoutEditor, SVG, properties, part editor, lazy Viewer and 3D assembly across 7 systems |
| `src/features/quotes/`, `src/features/pricing/`, `src/features/orders/`, `src/features/settings/` | Directory, ProjectGallery, RevisionsDialog, OrdersPanel, BusinessSettings, breakdown, A4 schedules, rate editor and costing |
| `src/adapters/`, `src/lib/supabase/`, `src/features/auth/`, `supabase/` | Typed Supabase adapter, Edge Functions (`save-quote`, `issue-revision`, `create-order`), RLS SQL migrations and Auth/Org onboarding |

**Demo rules** — New quotes default to shared dividers. Splits preserve proportions when resizing. Width or height of the first child rounds to whole mm and the second child receives the remainder. The demo limits a design to 16 openings and six levels of divisions, with each opening at least 300 × 300 mm and positive glass clearance. All sliders use two or three illustrative tracks. The 3D opening control moves active sliding sashes, tilts awnings outward, and swings casements and single/double doors. TODO: confirm project relationships, status transitions, shared profiles, clearances, mesh coverage, panel travel and system compatibility with a fabricator.

## Phase 5 additions

- **Phase 5A (Fabrication tools)** — Added CSV/JSON catalog import with preview validation and formula-injection protection, multi-select bulk editing (`%`, flat delta, unit and stock length overrides), safe manufacturing formula overrides (`CUT`, `W`, `H`, `SW`, `SH`, `GW`, `GH`, etc.), 1D cutting stock optimization (**Reports & print → Cutting plan** with bar diagrams, kerf, end trim, reusable offcuts and CSV export), and four additional window/door systems (**Three-track slider**, **Casement window**, **Top-hung awning**, **Double hinged door**) across geometry, BOM, SVG, and 3D.
- **Phase 5B (Business workflow)** — Added **Revisions** (atomic frozen snapshots, provisional guard for missing rates, approval decisions with customer PO reference, side-by-side revision diffing, and snapshot viewing unaffected by subsequent catalog rate changes), **Orders** (conversion from quote/approved revision, workshop fabrication stage checklist, payment ledger with exact decimal balance, and frozen workshop report printing), and **Business settings** (company profile, GSTIN, default prefixes/currency/taxes, and role capability matrix).
- **Phase 5C (Real-user readiness)** — Added versioned Postgres migrations (`supabase/migrations/202612220001..0003`) enforcing tenant-scoped foreign keys, forced RLS on every table, least-privilege grants, anti-tampering triggers blocking direct client writes to authoritative totals/snapshots, and atomic concurrency-checked RPCs (`save_quote_atomic`, `issue_quote_revision_atomic`, `create_order_atomic`, etc.), paired with Supabase Edge Functions sharing the pure TypeScript domain engine, Auth + Organization onboarding UI, secret-key leak protection, log redaction, and GitHub Actions CI.

## Last verification

- Format check, ESLint, strict type checks and production build passed. Non-blocking Vite warnings concern Zod annotations and chunk sizes.
- **80 Vitest tests passed** across 11 files, covering existing worked fixtures plus Phase 5A formulas, CSV/bulk operations, cutting optimization, new window/door BOM & 3D assemblies, Phase 5B revisions/approvals/orders/business settings, and Phase 5C Edge Function security, stale-version rejection, redaction, and SQL RLS structural checks.
- **23 Playwright E2E tests passed** in isolated Chrome contexts, covering all 21 prior tests plus `tests/phase5.spec.ts` (new designs across SVG/3D/BOM, CSV import & bulk edit, formulas, Cutting plan CSV, Business settings, R1/R2 diff & immutable R1 snapshot across catalog changes, and Order creation/shop checklist/payment persistence).

## Next session

1. Observe a fabricator completing a fresh quote unaided and record a hand-worked example using [the trial worksheet](FABRICATOR_TRIAL.md) to confirm production deduction, hardware, and pricing rules (`TODO: confirm`).
2. Start Docker Desktop + local Supabase (`npx supabase start` / `db reset`), replay `supabase/migrations/` and run `supabase/tests/rls_security.sql` plus `npx supabase gen types typescript --local` against the running Postgres container before deploying to production.
