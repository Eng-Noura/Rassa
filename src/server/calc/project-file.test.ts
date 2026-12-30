import { expect, it } from "vitest";
import { gunzipSync, gzipSync } from "node:zlib";
import { packProject, unpackProject } from "./project-file";

it("reads its own file and refuses a changed or foreign one", () => {
  const file = packProject({ number: "P-1" }, "secret");
  expect(unpackProject(file, "secret")).toEqual({ number: "P-1" });
  expect(unpackProject(file, "other")).toBeNull();
  expect(unpackProject(gzipSync(gunzipSync(file).toString().replace("P-1", "P-2")), "secret")).toBeNull();
  expect(unpackProject(Buffer.from("junk"), "secret")).toBeNull();
});
