# Window and door quoting for fabricators

Build a multi-tenant SaaS for fabricators to manage customers, design windows and doors, generate a bill of materials (BOM) and price quotes.

Use `screen recording.mp4` for workflow evidence only. Create original branding, styling, layouts and catalog data. Never reuse the recorded name, assets, customer details, part codes or rates. Keep the video out of version control. Use synthetic fixtures.

## Delivery order

1. **Build a local demo.** Open a sample quote immediately. Support creating a customer and quote, editing a two-panel SVG slider, live BOM and pricing, saving, reopening and printing. Calculate from clearly labeled sample rules and rates. Use localhost, fictional data and a browser storage adapter. Skip login and cloud setup.
2. **Test the product.** Run the checks below, then watch a fabricator complete a fresh quote unaided. Compare against a hand-worked example. Fix friction and confirm business rules.
3. **Prepare for real use.** Replace the demo adapter with Supabase and sample rules with validated ones. Meet the security and release gates below before using real customer data, issuing quotes or deploying publicly.
4. **Expand coverage.** Add confirmed door and window variants individually, each with a worked BOM and price test.
5. **Add Three.js last.** Lazy-load the view and verify dimensions and part IDs match the SVG.

## Demo acceptance checks

- Resize the frame, change glass and swap a handle. Verify the drawing, relevant BOM lines and price respond. Undo and redo the changes.
- Change quantity from one to two. Verify material quantities and the sample line total double exactly once. Remove a rate, verify the warning and save options, then restore it.
- Save, reload and reopen. Verify dimensions, selections and totals persist. Compare the print preview with the saved quote and check that it is clearly marked as a demo.

## Reference workflow

Use these timestamps for detail. Menu labels alone do not define scope.

- **00:00–00:12** Open a quote from a searchable, filterable list. Review design previews, quantities, prices and totals. Start a design with required code and quantity, plus name, location, floor, notes and glass selection.
- **00:13–00:40** Draw a rectangle. Click dimension labels to edit width and height. The entries `8f` and `7f` display as `2438` and `2134`. Apply a two-panel slider, confirm the suggested two-track system and show panel dimensions and the inside/outside track diagram.
- **00:41–01:09** Highlight a selected sash, change its profile, inspect reinforcement and preview a handle. Offer one side or all sides of the selected panel. On save, group missing rates by category and offer cancel, open pricing or save anyway. Refresh quote totals and reopen the design.
- **01:10–01:50** Review profiles, reinforcement, glass, screws, gaskets and fabrication hardware by size or count, unit, rate and amount. Show subtotals and total. Return to the quote and open its printable report.

## Unresolved product rules

Mark unknowns `TODO: confirm`. Document and test decisions before implementing production formulas.

- TODO: confirm customer creation fields, project-to-quote relationships, status transitions and role permissions.
- TODO: confirm door behavior, other shapes, system compatibility and how edits propagate between panels.
- TODO: confirm precision and why dimensions differ before and after reopening. Never infer deductions from the example.
- TODO: confirm cut allowances, overlaps, glass clearances, weight conversions and hardware quantities.
- TODO: confirm how BOM cost becomes selling price, including adjustments, taxes, rounding and how incomplete prices appear on reports. The recording ends while the report opens.

## Architecture and conventions

- **UI** — Use React, strict TypeScript and Vite. Organize `src/features/` by workflow. Share Tailwind and shadcn/ui primitives in `src/components/ui/`. Isolate Supabase calls in typed adapters. Validate external inputs at runtime.
- **Model** — Persist one versioned design document with stable IDs for frames, openings, sashes, glass and hardware. Use millimetres internally. Keep entered dimensions separate from derived cuts. Reject impossible geometry and nonpositive or fractional item counts.
- **Engine** — Share pure TypeScript geometry, BOM and pricing functions between the browser and Supabase Edge Functions. Pass versioned catalog rules as data. Derive SVG, thumbnails, track diagrams and later 3D from the model. Never calculate materials from rendered pixels.
- **Designer** — Make every SVG part and dimension clickable and keyboard accessible by ID. Map pointer coordinates through the SVG viewport. In Zustand, separate selection and zoom from draft history. Apply creates one undo step, Cancel discards the preview and Save persists the draft.
- **Pricing** — Trace each BOM line to its element, part, rule, quantity and unit. Apply design quantity once. Use decimal arithmetic, explicit currency and defined rounding points. Distinguish missing rates from zero and mark partial totals incomplete.

## Security and persistence for real use

- Use Supabase Auth and Postgres. Scope business rows by organization. Enforce membership via [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) on every exposed table, checking existing and proposed rows. Use tenant-scoped foreign keys, indexed memberships and least-privilege grants. Restrict function execution and prevent self-granted access.
- Only use a [publishable key](https://supabase.com/docs/guides/database/secure-data) in the browser. Keep secrets and service-role keys out of `VITE_*`, source control and logs. Redact customer details and tokens.
- Recheck authorization and recompute prices server-side from trusted catalog data. Prevent direct client writes to authoritative totals. Save revisions atomically, reject stale updates and preserve drafts on failure. Snapshot design inputs, rules, rates, line items and totals so later catalog changes cannot alter issued quotes.

## Engineering workflow

Inspect existing files and preserve unrelated edits. Work in small changes. Dependencies are locked in `package-lock.json` (`npm ci` for a clean install). Use `npm run dev -- --port 5173 --strictPort` for the local demo, `npm run typecheck` and `npm run build` for strict type-checking and production bundling, `npm test` for Vitest unit tests, and `npm run test:e2e` for Playwright browser checks. Report results and any unverified behavior.

### Production release gates

- Require formatting, lint, strict type checks, tests and a production build in CI. Add a regression test for each bug fix.
- Use Vitest with hand-checked fixtures for conversions, invalid geometry, scoped edits, quantity scaling, missing rates and rounding. Test undo/redo and keyboard selection under zoom.
- Add versioned SQL in `supabase/migrations/`, regenerate database types and replay migrations locally. Test authorized access, anonymous denial, cross-tenant reads and writes, and tampered totals against local Supabase.
- Use Playwright for customer → quote → design → save → reopen → BOM → report. Verify input dimensions, selections and prices survive reload. Change catalog rates and prove issued quotes stay unchanged.
