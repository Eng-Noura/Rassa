// "Show me" step by step. A step with `button` moves on when the person presses that button; one without waits for "Next".
import type { Lang } from "./assistant-text";

export interface Step { button?: string; text: Record<Lang, string> }
export interface Guide { path: string; steps: Step[] }

export const GUIDES = {
  nest2d: { path: "/takeoff/nesting", steps: [
    { button: "Import plates from Part List", text: { en: "Press Import plates from Part List. If your plates are already in, press Next.", ar: "دوس Import plates from Part List. ولو الألواح متستوردة خلاص، دوس التالي." } },
    { button: "2 · Sheet & settings", text: { en: "Open Sheet & settings.", ar: "افتح Sheet & settings." } },
    { button: "Optimize nest", text: { en: "Check the sheet size, then press Optimize nest.", ar: "راجع مقاس اللوح، وبعدين دوس Optimize nest." } },
    { button: "Save nest", text: { en: "Wait for the result, then press Save nest.", ar: "استنى النتيجة، وبعدين دوس Save nest." } },
  ] },
  nest1d: { path: "/takeoff/nesting?view=1d", steps: [
    { button: "Import bars/pipes from Part List", text: { en: "Press Import bars/pipes from Part List. If they are already in, press Next.", ar: "دوس Import bars/pipes from Part List. ولو متستوردين خلاص، دوس التالي." } },
    { text: { en: "Check the stock lengths, then press Next.", ar: "راجع أطوال الخام، وبعدين دوس التالي." } },
    { button: "Optimize cutting", text: { en: "Press Optimize cutting.", ar: "دوس Optimize cutting." } },
  ] },
  addPart: { path: "/takeoff", steps: [
    { button: "Add Part", text: { en: "Press Add Part.", ar: "دوس Add Part." } },
    { button: "Add to Part List", text: { en: "Pick a shape, fill material, thickness, sizes and quantity, then press Add to Part List.", ar: "اختار الشكل، واملأ الخامة والتخانة والمقاسات والكمية، وبعدين دوس Add to Part List." } },
  ] },
  excel: { path: "/takeoff", steps: [
    { button: "Import", text: { en: "Press Import.", ar: "دوس Import." } },
    { button: "Part List —", text: { en: "Choose Part List — Excel or CSV.", ar: "اختار Part List — Excel or CSV." } },
    { text: { en: "Pick your file, check the preview and import. Then press Done.", ar: "اختار الملف، راجع المعاينة واستورد. وبعدين دوس تم." } },
  ] },
} satisfies Record<string, Guide>;

/** The walk-through for an answer; `question` is the English written one, when known. Others get the single ring. */
export function guideFor(category: string, question?: string): Guide | undefined {
  if (category === "1D nesting") return GUIDES.nest1d;
  if (category === "2D nesting") return !question || question === "How do I nest plates?" ? GUIDES.nest2d : undefined;
  if (category !== "Adding parts") return undefined;
  if (question?.startsWith("Excel template")) return GUIDES.excel;
  return !question || question.startsWith("Add Part") ? GUIDES.addPart : undefined;
}
