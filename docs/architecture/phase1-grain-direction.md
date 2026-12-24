# Design decision: plate size, outline orientation and grain direction

## Decision
**Keep** `lengthMm >= widthMm`, and redefine what it means: `lengthMm` / `widthMm` are the plate's **canonical size**
(longest and shortest side). They say nothing about orientation.

| Fact | Where it lives |
|---|---|
| Size | `plate_props.lengthMm >= widthMm` |
| Orientation as drawn | `part_geometries.outline`, `extentXMm`, `extentYMm` (no ordering, never rotated to fit) |
| Rolling direction | `grainDirection`: `ALONG_LENGTH`, `ALONG_WIDTH`, or NULL = unknown (never "no grain") |

`grainDirection` is optional on `plate_props`, `sheet_stock_props` and `nesting_sheets`, and is relative to that
object's own length axis. A deferred constraint trigger requires a plate's size to equal its outline's extents.
For an outline, the length axis is X when `extentX >= extentY`, otherwise Y (`src/server/calc/plate-orientation.ts`).

## Alternatives rejected
- **Length/Width as physical dimensions (drop the constraint).** The same plate could be stored two ways, which complicates
  matching, grouping and stock comparison, and would still not record grain.
- **Encode grain by which side is "length".** Unknown grain could not be expressed.
- **A rotation angle.** Not needed until a requirement for off-axis grain exists.

## Future 2D nesting (not implemented)
If both the part's and the sheet's grain are known, only rotations that align the two axes are allowed (0/180 or 90/270).
If either is unknown, nothing can be inferred: the product rule (allow with a warning, or require the value) is still to be decided.

## Limits
- A square plate has no distinguishable length axis, so its grain cannot be mapped to the outline (the helper returns null).
- Extents are the outline's bounding box in its own axes: a shape drawn at an angle stores the box of the tilted drawing,
  which will not match its true size. Importers must normalise the angle first or reject it.
