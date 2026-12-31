import { expect, it } from "vitest";
import { TOPICS } from "./assistant-data";
import { AR } from "./assistant-data-ar";
import { questionKey } from "./assistant-key";

it.each(TOPICS)("has every $category question in Arabic", (topic) => {
  expect(AR[topic.category]?.questions.length).toBe(topic.questions.length);
});

it("treats spellings of one question as the same", () => {
  expect(questionKey("Can I nest by hand?")).toBe(questionKey(" can i nest by hand "));
  expect(questionKey("إزاي أرص؟")).toBe(questionKey("ازاي ارص"));
});
