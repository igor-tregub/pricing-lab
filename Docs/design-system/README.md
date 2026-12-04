# Design system: visual reference

Source files of the "Pricing Prototype – Design System" canvas, a Claude design artifact. They are a **visual reference**, not app code. The app's real design system is built from them in Task 1b of the implementation plan (`Docs/superpowers/plans/2026-12-03-pricing-prototype.md`).

| File | Board |
|---|---|
| `Main.dc.html` | 1 · Colour tokens |
| `Type.dc.html` | 2 · Type, numbers, spacing |
| `Components.dc.html` | 3 · Components |
| `Readout.dc.html` | 4 · Example: experiment readout |
| `Venn.dc.html` | 5 · Segment overlap (Venn), interactive |
| `Upset.dc.html` | 6 · Segment overlap (UpSet), interactive |
| `canvas.json` | Index: board titles and positions on the canvas |

## Reading these files

- Each `.dc.html` is HTML with inline styles. All colours, sizes and number examples can be read straight from the markup.
- They use the canvas's own component format (`<x-dc>`, `<sc-for>`, `<sc-if>`, `{{ hole }}` placeholders and a `DCLogic` script block), so they don't render fully when opened directly in a browser. Static boards (1–3) show their content; the `{{ … }}` values on boards 4–6 only fill in inside the canvas.
- Sample data is invented and consistent within each board. All money is in EUR, as in the plan's Global Constraints.

## Rules

- **Task 1b's written spec wins** if it and these files disagree. The plan is what the coding agent follows.
- **Don't import these files into `frontend/`.** Task 1b re-creates them as Tailwind tokens, `lib/format.ts` and React components in `components/ui/`.
- **When the canvas changes,** copy the changed files here and update Task 1b in the same commit.
