// The sparrow solver in a Web Worker. It is downloaded only when "Strong optimise" is first used.
import type { StripSolver } from "../deep-nest";

export function sparrowSolver(shouldStop: () => boolean): { solve: StripSolver; close: () => void } {
  let worker: Worker | null = null;
  const close = () => {
    worker?.terminate();
    worker = null;
  };
  const solve: StripSolver = (instance, seconds) =>
    new Promise((resolve, reject) => {
      const w = (worker ??= new Worker("/nest/sparrow/worker.js"));
      const end = (run: () => void) => {
        clearInterval(watch);
        w.onmessage = w.onerror = null;
        run();
      };
      // a solve cannot be interrupted from outside, so Stop ends the worker
      const watch = setInterval(() => {
        if (!shouldStop()) return;
        close();
        end(() => reject(new Error("stopped")));
      }, 200);
      w.onmessage = (e: MessageEvent<{ ok: boolean; output?: string; error?: string }>) =>
        end(() => (e.data.ok ? resolve(e.data.output!) : (close(), reject(new Error(e.data.error)))));
      w.onerror = (e) => end(() => (close(), reject(new Error(e.message || "The nesting module could not be loaded."))));
      w.postMessage({ instance, exploreS: seconds * 0.8, compressS: seconds * 0.2, seed: 1 });
    });
  return { solve, close };
}
