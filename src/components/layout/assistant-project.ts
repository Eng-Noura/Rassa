// Questions about the open project ("how many sheets did I use?"). They are worked out in the browser from the
// project's own data: neither the question nor the numbers go to the AI.
import { normalise } from "./assistant-search";
import type { Lang } from "./assistant-text";

export type Fact = "material" | "thickness" | "parts" | "sheets" | "bars" | "use" | "left" | "segment";

/** a sheet used below this is worth a word */
export const LOW_USE = 50;
export interface LowSheet { sheet: number; use: number }

/** The warning about badly used sheets, worst first; "" when there is none. */
export function lowSheetWarning(low: LowSheet[], lang: Lang): string {
  if (!low.length) return "";
  const worst = [...low].sort((a, b) => a.use - b.use).slice(0, 3);
  const list = worst.map((s) => `• ${lang === "ar" ? "لوح" : "Sheet"} ${s.sheet}: ${s.use.toFixed(1)}%`).join("\n");
  return lang === "ar"
    ? `فيه ${low.length} لوح استغلاله أقل من ${LOW_USE}%:\n${list}\nجرب تعمل Optimize nest تاني أو تغير مقاس اللوح. ولو ده آخر لوح، استخدم Fit to parts.`
    : `Sheets used below ${LOW_USE}%: ${low.length}\n${list}\nTry Optimize nest again or another sheet size. If it is the last sheet, use Fit to parts.`;
}

export interface Facts {
  /** Part List rows; `name` is the description */
  parts: { name: string; partType: string; material: string | null; thicknessMm: number | null }[];
  /** the saved 2D nest; null = never run */
  nest2d: { sheets: number; use: number; placed: number; left: number; low: LowSheet[] } | null;
  nest1d: { bars: number } | null;
  /** parts too big for the 2D sheets; null = no parts imported there yet */
  segment?: { names: string[] } | null;
}

export const PROJECT_QUESTIONS: Record<Fact, Record<Lang, string>> = {
  material: { en: "How many parts have no material?", ar: "فاضل كام قطعة من غير خامة؟" },
  thickness: { en: "How many plates have no thickness?", ar: "كام لوح من غير تخانة؟" },
  parts: { en: "How many parts are in my project?", ar: "عندي كام قطعة في المشروع؟" },
  sheets: { en: "How many sheets did I use?", ar: "استخدمت كام لوح؟" },
  bars: { en: "How many bars did I use?", ar: "استخدمت كام عود؟" },
  use: { en: "What is my material utilization?", ar: "نسبة استغلال الخامة كام؟" },
  segment: { en: "How many parts need segmentation?", ar: "كام قطعة محتاجة تتقسم؟" },
  left: { en: "How many pieces are not nested yet?", ar: "فاضل كام قطعة ماترصتش؟" },
};

/** Which fact is asked for; null = not a question about the open project (how-to questions among them). */
export function projectFact(text: string): Fact | null {
  const q = normalise(text);
  if (/ازاي|طريقه|how (do|to|can)/.test(q)) return null;
  // "لا اقصد يتقسم": a correction of the last question still asks for the number
  if (!/كام|كم |عدد|فاضل|نسبه|استخدمت|اقصد|قصدي|i mean|how (many|much)|what is my|utili[sz]ation/.test(q)) return null;
  // before "parts": "كام بارت محتاج يتقسم" (people also say يتقص for this)
  if (/(ي|ت|م)ت?ق(سم|ص)|تقسيم|segment|split/.test(q)) return "segment";
  if (/خامه|material(?! utili)/.test(q) && !/استغلال|utili/.test(q)) return "material";
  if (/تخانه|سمك|thickness/.test(q)) return "thickness";
  if (/استغلال|هالك|utili|waste/.test(q)) return "use";
  if (/مترصت|ماترصت|not (yet )?(nested|placed)|left to (nest|place)|unplaced/.test(q)) return "left";
  if (/عود|عيدان|قضيب|قضبان|\bbars?\b/.test(q)) return "bars";
  if (/قطع|بارت|\bparts?\b|pieces?/.test(q)) return "parts";
  if (/لوح|الواح|شيت|sheets?/.test(q)) return "sheets";
  return null;
}

export function projectAnswer(fact: Fact, f: Facts, lang: Lang): string {
  const ar = lang === "ar";
  if (fact === "material" || fact === "thickness") {
    const rows = f.parts.filter((p) => (fact === "material" ? p.partType !== "ACCESSORY" && !p.material : p.partType === "PLATE" && !p.thicknessMm));
    const what = fact === "material" ? (ar ? "خامة" : "material") : ar ? "تخانة" : "thickness";
    if (!rows.length) return ar ? `مفيش أصناف ناقصها ${what}.` : `No rows are missing a ${what}.`;
    const names = rows.slice(0, 5).map((p) => `• ${p.name}`).join("\n") + (rows.length > 5 ? "\n…" : "");
    return `${ar ? `فيه ${rows.length} صنف في الـ Part List من غير ${what}:` : `Part List rows without a ${what}: ${rows.length}`}\n${names}`;
  }
  if (fact === "segment") {
    const s = f.segment;
    if (!s) return ar ? "مفيش قطع في 2D Nesting لسه. دوس Import plates from Part List الأول." : "There are no parts in 2D Nesting yet. Press Import plates from Part List first.";
    if (!s.names.length) return ar ? "مفيش قطع محتاجة تتقسم." : "No part needs segmentation.";
    const names = s.names.slice(0, 5).map((n) => `• ${n}`).join("\n") + (s.names.length > 5 ? "\n…" : "");
    return ar
      ? `فيه ${s.names.length} قطعة محتاجة تتقسم:\n${names}\nتقدر تشوفهم من زرار Needs segmentation في 2D Nesting.`
      : `Parts that need segmentation: ${s.names.length}\n${names}\nSee them with the Needs segmentation button in 2D Nesting.`;
  }
  if (fact === "parts") {
    const plates = f.parts.filter((p) => p.partType === "PLATE").length;
    return ar ? `الـ Part List فيه ${f.parts.length} صنف، منهم ${plates} ألواح.` : `Rows in the Part List: ${f.parts.length}, of which plates: ${plates}.`;
  }
  if (fact === "bars") {
    if (!f.nest1d) return ar ? "مفيش نتيجة 1D محفوظة. شغّل Optimize cutting في 1D Nesting الأول." : "There is no saved 1D result. Run Optimize cutting in 1D Nesting first.";
    return ar ? `عدد الأعواد في الـ 1D Nesting: ${f.nest1d.bars}.` : `Bars used in 1D Nesting: ${f.nest1d.bars}.`;
  }
  const n = f.nest2d;
  if (!n) return ar ? "مفيش نتيجة 2D محفوظة. شغّل Optimize nest في 2D Nesting الأول." : "There is no saved 2D result. Run Optimize nest in 2D Nesting first.";
  const use = n.use.toFixed(1);
  if (fact === "use") return ar ? `استغلال الخامة ${use}% والهالك ${(100 - n.use).toFixed(1)}%.` : `Material utilization is ${use}%, waste ${(100 - n.use).toFixed(1)}%.`;
  if (fact === "left") return ar ? `فاضل ${n.left} قطعة ماترصتش، واترص ${n.placed}.` : `Pieces left to place: ${n.left}. Placed: ${n.placed}.`;
  return ar ? `استخدمت ${n.sheets} لوح في 2D Nesting، باستغلال ${use}%.` : `Sheets used in 2D Nesting: ${n.sheets}, at ${use}% utilization.`;
}
