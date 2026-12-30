import { expect, it } from "vitest";
import { search } from "./assistant-search";

it.each([
  ["How do I add a pipe?", "Pipes and branches"],
  ["ازاي اضيف ماسورة", "Pipes and branches"],
  ["عاوزة استورد من الاكسل", "Adding parts"],
  ["ابعت المشروع لزميلي", "Sharing projects"],
  ["عندي كوبون خصم", "Subscription"],
  ["اقسم اللوح الكبير ازاي", "Segmenting"],
])("%s", (question, category) => {
  expect(search(question)[0]?.category).toBe(category);
});

it("is not sure about something unrelated", () => {
  expect(search("what is the weather today")[0]?.sure ?? false).toBe(false);
});
