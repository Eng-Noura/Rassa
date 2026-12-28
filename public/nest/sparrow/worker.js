/* Runs one sparrow strip-packing solve off the page's thread. The page ends the worker to stop it. */
importScripts("nw.js");
const ready = wasm_bindgen({ module_or_path: "nw_bg.wasm" });
self.onmessage = async (e) => {
  try {
    await ready;
    const { instance, exploreS, compressS, seed } = e.data;
    self.postMessage({ ok: true, output: wasm_bindgen.solve(instance, exploreS, compressS, seed) });
  } catch (err) {
    self.postMessage({ ok: false, error: String(err) });
  }
};
