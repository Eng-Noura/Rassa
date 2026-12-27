"use client";
// Loads the PlaneGCS solver (WASM, LGPL-2.0-or-later, used unmodified) only when the drawing tab is first opened.
import * as React from "react";
import type { Gcs } from "@/lib/sketch/solve";

let loading: Promise<Gcs> | null = null;

async function load(): Promise<Gcs> {
  const { make_gcs_wrapper } = await import("@salusoft89/planegcs");
  const wasm = new URL("@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm", import.meta.url).toString();
  return (await make_gcs_wrapper(wasm)) as unknown as Gcs;
}

export function useSolver() {
  const [state, setState] = React.useState<{ solver: Gcs | null; failed: boolean }>({ solver: null, failed: false });
  React.useEffect(() => {
    let live = true;
    (loading ??= load()).then(
      (solver) => live && setState({ solver, failed: false }),
      () => {
        loading = null;
        if (live) setState({ solver: null, failed: true });
      },
    );
    return () => { live = false; };
  }, []);
  return state;
}
