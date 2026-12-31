import { expect, it } from "vitest";
import { PROJECT_QUESTIONS, lowSheetWarning, projectAnswer, projectFact, type Fact, type Facts } from "./assistant-project";
import { TOPICS } from "./assistant-data";
import { AR } from "./assistant-data-ar";

it.each(Object.entries(PROJECT_QUESTIONS))("understands its own %s question in both languages", (fact, q) => {
  expect(projectFact(q.en)).toBe(fact);
  expect(projectFact(q.ar)).toBe(fact);
});

it("leaves the how-to questions to the written answers", () => {
  const written = [...TOPICS.flatMap((t) => t.questions.map(([q]) => q)), ...Object.values(AR).flatMap((t) => t.questions.map(([q]) => q))];
  expect(written.filter((q) => projectFact(q))).toEqual([]);
});

it("counts the rows without a material", () => {
  const facts: Facts = { nest2d: null, nest1d: null, parts: [
    { name: "P1", partType: "PLATE", material: null, thicknessMm: 8 },
    { name: "Bolt", partType: "ACCESSORY", material: null, thicknessMm: null },
  ] };
  expect(projectAnswer("material" as Fact, facts, "en")).toBe("Part List rows without a material: 1\n• P1");
  expect(projectAnswer("sheets", facts, "ar")).toContain("Optimize nest");
});

it("warns about badly used sheets, worst first", () => {
  expect(lowSheetWarning([], "en")).toBe("");
  const text = lowSheetWarning([{ sheet: 4, use: 30 }, { sheet: 1, use: 7.2 }], "en");
  expect(text.indexOf("Sheet 1: 7.2%")).toBeLessThan(text.indexOf("Sheet 4: 30.0%"));
});

it.each(["كام بارت هنا محتاج يتقص", "لا اقصد يتقسم", "في كام بارت محتاج يتقسم", "how many parts need splitting?"])("%s asks about segmentation", (q) => {
  expect(projectFact(q)).toBe("segment");
});
