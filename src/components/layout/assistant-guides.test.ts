import { expect, it } from "vitest";
import { TOPICS } from "./assistant-data";
import { GUIDES, guideFor } from "./assistant-guides";

it("walks through the written how-to questions", () => {
  const walked = TOPICS.flatMap((t) => t.questions.filter(([q]) => guideFor(t.category, q)).map(([q]) => q));
  expect(walked).toEqual(["Add Part: what are the steps?", "Excel template: what are the steps?", "How do I nest plates?", "How do I nest bars and pipes?"]);
  expect(guideFor("2D nesting")).toBe(GUIDES.nest2d);
  expect(guideFor("Pricing")).toBeUndefined();
});
