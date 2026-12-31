// Two spellings of one question ("Can I nest by hand?" / "can i nest by hand") give the same key.
import { normalise } from "./assistant-search";

export const questionKey = (question: string) => normalise(question).replace(/[^a-z0-9\u0621-\u064A\u0660-\u0669]+/g, " ").trim();
