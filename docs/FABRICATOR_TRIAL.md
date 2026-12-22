# Phase 2 · Fabricator Trial & Worked-Example Worksheet

Use this sheet to run an **unaided fabricator trial** on the local demo and capture one **hand-worked real example** plus decisions for the unresolved `TODO: confirm` rules in `AGENTS.md`.

> **Rule:** Never infer deductions, clearances, or markup formulas from the reference recording or demo sample data. Record only what a fabricator confirms or writes down.

---

## 1. Before the session

1. Start the demo server in PowerShell:
   ```powershell
   npm.cmd run dev -- --port 5173 --strictPort
   ```
2. Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) in Chrome.
3. For a fresh trial, use a separate private browser window. Keep it open through the save, reload and print steps to preserve the trial data without changing existing quotes.
4. **Stay silent during tasks.** Let the fabricator drive the mouse/keyboard unaided. Only step in if they are completely blocked, and log the moment as friction.

---

## 2. Unaided trial tasks & friction log

Ask the fabricator to complete these tasks in order using fictional customer/project names:

1. **Browse & create:** Open the Quotes list, filter or search, then create a new customer and a new quote.
2. **Add a window:** Add a new window item with code, quantity `2`, location, floor, notes, and glass choice.
3. **Resize & track view:** Change width and height using their preferred units (e.g., `8f × 7f` or millimetres) on the drawing or inspector. Open the track layout diagram.
4. **Edit parts:** Select one sash side and change its profile (try one side vs. one panel vs. both panels). Preview a glass or handle change, cancel once, apply once, then test Undo/Redo.
5. **BOM & pricing:** Review the Bill of Materials, clear one rate in Pricing, try saving to see the warning, restore or zero the rate, save the quote, reload the browser, reopen the quote, and open **Preview & print**.
6. **Mixed quote** — Add a fixed window and a hinged door. Check the opening direction in 3D, review the combined materials and export the CSV. Apply sample percentages and compare the printed amounts with the quote breakdown. Note which adjustments the customer should see.

### Friction log

| Task # | Where they hesitated / got stuck | What they expected or looked for | Severity (Blocker / Minor) | Proposed fix |
| --- | --- | --- | --- | --- |
| | | | | |
| | | | | |
| | | | | |

---

## 3. Hand-worked example capture sheet

Ask the fabricator to price **one real two-panel slider** the way their shop actually calculates it (spreadsheet, calculator, or paper). Fill in exact numbers and units so we can turn this into an automated Vitest fixture.

### A. Inputs

- **System / profile series name:**
- **Overall opening / frame size (entered):** Width = ______ (mm / ft / in) · Height = ______ (mm / ft / in)
- **Quantity:** ______
- **Glass specification:**
- **Finish / coating:**
- **Handle / lock type:**

### B. Geometry & cutting rules used by the shop

- **Outer frame cut lengths & deduction/allowance:**
- **Sash width / height formula (including centre interlock / overlap):**
- **Sash profile options (can top/bottom/left/right differ, or whole sash only?):**
- **Glass cut size (clearance / pocket deduction from sash or opening):**
- **Steel reinforcement rule (which bars get steel, deduction, kg/m conversion):**

### C. Quantities & BOM lines (for Qty = 1, then Qty = 2)

| Category | Item / Material | Cut / Count Formula | Qty (1 window) | Unit | Rate | Line Amount |
| --- | --- | --- | --- | --- | --- | --- |
| Profiles | Outer frame | | | | | |
| Profiles | Sash / Interlock / Bead | | | | | |
| Reinforcement | Steel insert | | | | | |
| Glass | Glass pane | | | | | |
| Gaskets | EPDM / glazing seal / woolpile | | | | | |
| Screws | Fasteners / corner cleats | | | | | |
| Hardware | Rollers / handles / locks / stoppers | | | | | |
| Fabrication | Coating / assembly / labour | | | | | |

### D. Cost to selling price

- **Wastage / offcut allowance (% or bar-length optimization?):**
- **Markup / margin / overhead:**
- **Discount handling:**
- **Taxes (e.g., GST % and whether per-line or on subtotal):**
- **Rounding rules (per cut, per item, or quote total only?):**
- **Final quoted unit price & total for Qty = 2:**

---

## 4. Five `TODO: confirm` business rule decisions

Confirm each point with the fabricator before Phase 3 production formulas and database schema changes:

1. **Customers, projects, statuses & roles**
   - Required vs. optional customer fields (GSTIN, billing vs. site address, contact person)?
   - Can one customer have multiple projects, each with multiple quotes/revisions, or just Customer → Quotes?
   - Quote status lifecycle (e.g., `Draft → Sent → Approved / Revised / Expired`) and which roles (estimator, owner, viewer) can edit rates, issue quotes, or see raw BOM costs?

2. **Window/door variants, shapes & panel propagation**
   - Next priority systems after 2-track slider (3-track slider, casement, fixed, door, ventilator)?
   - Should changing glass, handle, or finish ever be per-panel instead of whole-window?
   - When one sash rail profile changes, should opposite/matching rails update automatically or stay independent?

3. **Dimension entry, precision & reopening behavior**
   - Which units do fabricators enter most (`mm`, `ft`, `ft-in` like `8'6"`, `cm`, `in`)?
   - Should entered dimensions stay exact as typed (e.g. `8 ft` vs. `2438 mm` vs. `2438.4 mm`) and how should deductions display after reopening a saved design?

4. **Allowances, overlaps, clearances, weight & hardware**
   - Confirmed values from Section 3B & 3C above (interlock overlap, sash deduction, glass bite/clearance, bar length & wastage, steel kg/m, screws/rollers/gaskets per sash/window).

5. **BOM cost → selling price & incomplete reports**
   - Confirm markup/margin, wastage, discounts, GST/tax rules, and rounding points from Section 3D.
   - If any rate is missing, should printing/issuing a quote be **blocked** completely, or allowed as an explicit **incomplete draft/estimate**?
