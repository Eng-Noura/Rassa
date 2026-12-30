// The Rassa robot: one picture per mood, from public/assistant.
import * as React from "react";
import { cn } from "@/lib/utils";

export type Mood = "wave" | "think" | "idea" | "present" | "tablet" | "laptop" | "celebrate" | "thumbs" | "ok" | "point" | "warning" | "info" | "confused" | "error" | "waiting" | "book" | "search" | "support" | "gear" | "folder" | "chart" | "success" | "jump" | "relax";

export function Mascot({ mood, className }: { mood: Mood; className?: string }) {
  // decoration only: the message beside it says what happened
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/assistant/${mood}.png`} alt="" width={160} height={160} className={cn("h-12 w-12 shrink-0 object-contain", className)} />;
}

/** The robot with a ready message beside it. */
export function MascotNote({ mood, children }: { mood: Mood; children: React.ReactNode }) {
  return (
    <div role="status" className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300">
      <Mascot mood={mood} />
      <p>{children}</p>
    </div>
  );
}
