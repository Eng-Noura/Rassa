// The assistant's written answers: category -> question -> reply. Button names are the ones on screen.
export interface Topic { category: string; questions: [question: string, answer: string][] }

export const TOPICS: Topic[] = [
  { category: "Getting started", questions: [
    ["How does Rassa work?", "1. Create or choose a project.\n2. Take-off: build the Part List.\n3. Nesting: lay plates on sheets (2D) or cut bars and pipes (1D).\n4. Pricing: estimate and quotation."],
    ["How do I start a project?", "If no project is open, press New project, or select one from the list. The Part List belongs to that project."],
  ] },
  { category: "Adding parts", questions: [
    ["What are the ways to add parts?", "1. Add Part: one part at a time.\n2. Import > DXF files: plates from drawings.\n3. Import > Part List (Excel or CSV): many parts at once."],
    ["Add Part: what are the steps?", "1. On the Take-off Part List press Add Part.\n2. Pick a shape in the Shape Library, or use Manual Drawing.\n3. Enter material, thickness, sizes and quantity.\n4. Press Add to Part List."],
    ["DXF import: what are the steps?", "1. Press Import > DXF files (plates).\n2. Drop the .dxf files and check the drawing units.\n3. Review thickness, material and quantity.\n4. Confirm. DXF parts are plates."],
    ["Excel template: what are the steps?", "1. Import > Download Part List template (Excel).\n2. Fill at least Description, Shape / Type and Qty / set.\n3. Import > Part List (Excel or CSV).\n4. Check the preview, leave out wrong rows, then import."],
  ] },
  { category: "Pipes and branches", questions: [
    ["How do I add a pipe?", "1. Add Part > Pipes.\n2. Choose the size, then the wall thickness.\n3. Enter the length and quantity, then add it."],
    ["How do I add a branch?", "1. Add Part > Branches.\n2. Choose T-Branch, Angled or Offset.\n3. Enter both diameters and walls, the angle and the length.\n4. Check the 3D model, then Add to Part List."],
    ["Why is my branch rejected?", "Read the message beside the robot. Usually the branch is larger than the main, the offset passes its side, the angle is outside 15° to 90°, or the hole runs off the main pipe."],
  ] },
  { category: "2D nesting", questions: [
    ["How do I nest plates?", "1. Open 2D Nesting.\n2. Press Import plates from Part List (or Import parts for files).\n3. Set the sheet sizes and settings.\n4. Press Optimize nest.\n5. Save nest."],
    ["Where are the settings?", "Open Sheet & settings: sheet length and width, edge margin, part spacing, grid cell, rotation, optimize time, auto-pair triangles and common cut line. They apply the next time you press Optimize nest."],
    ["Can I nest by hand?", "Yes. In Manual nesting, drag a part from the list onto the sheet. Press M to measure, and set Edge margin and Gap for manual placing."],
    ["How do I export the result?", "Use Export > Export DXF. You can also press Register remnants for offcuts, or Send to Materials for the sheets needed."],
  ] },
  { category: "Segmenting", questions: [
    ["When do I segment a part?", "When a plate is too big for your sheets, split it into welded pieces."],
    ["What are the steps?", "1. In 2D Nesting open the part's menu.\n2. Choose Segment part.\n3. Set the pieces, sheets and weld settings.\n4. Check the result, then Apply Segments."],
    ["How do I change or export segments?", "Open the part's menu and choose Edit segmentation. Undo it before duplicating or resizing the part. Export segments (DXF + report) downloads the files."],
  ] },
  { category: "1D nesting", questions: [
    ["How do I nest bars and pipes?", "1. Add bars, pipes or profiles to the Part List.\n2. Open 1D Nesting.\n3. Set the stock lengths, then press Optimize cutting."],
  ] },
];
