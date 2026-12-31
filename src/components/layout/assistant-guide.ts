// Where each topic lives in the app, for "Show me", the page-aware order and the first-time tour.

export const PLACES: Record<string, { path: string; button?: string }> = {
  "Getting started": { path: "/projects", button: "New Project" },
  "Adding parts": { path: "/takeoff", button: "Add Part" },
  "Pipes and branches": { path: "/takeoff", button: "Add Part" },
  "2D nesting": { path: "/takeoff/nesting", button: "Optimize nest" },
  "Segmenting": { path: "/takeoff/nesting" },
  "1D nesting": { path: "/takeoff/nesting?view=1d", button: "Optimize cutting" },
  "1D settings": { path: "/takeoff/nesting?view=1d" },
  "Part List tools": { path: "/takeoff" },
  "Pricing": { path: "/takeoff/pricing" },
  "Sharing projects": { path: "/projects" },
  "Subscription": { path: "/billing" },
};

/** Questions that point at another button than their topic does. */
export const BUTTONS: Record<string, string> = {
  "DXF import: what are the steps?": "Import",
  "Excel template: what are the steps?": "Import",
  "Where are the settings?": "Sheet & settings",
  "How do I export the result?": "Export",
};

export function topicOfPage(path: string, search: string): string | undefined {
  if (path.startsWith("/takeoff/nesting")) return search.includes("view=1d") ? "1D nesting" : "2D nesting";
  if (path.startsWith("/takeoff")) return "Adding parts";
  if (path.startsWith("/projects")) return "Getting started";
}

export const TOUR_AR = [
  "أهلاً بيك في Rassa! دي جولة سريعة.",
  "ابدأ من Projects: اعمل مشروع أو اختار واحد.",
  "ابني الـ Part List هنا: Add Part أو Import.",
  "رص الألواح على الشيتات في 2D Nesting.",
  "قص القضبان والمواسير في 1D Nesting.",
  "اسألني في أي وقت. وتقدر تسحبني للمكان اللي يريحك.",
];

export const TOUR: { text: string; href?: string }[] = [
  { text: "Welcome to Rassa! Here is a quick look around." },
  { text: "Start in Projects: create a project or choose one.", href: "/projects" },
  { text: "Build your Part List here: Add Part or Import.", href: "/takeoff" },
  { text: "Lay plates on sheets in 2D Nesting.", href: "/takeoff/nesting" },
  { text: "Cut bars and pipes in 1D Nesting.", href: "/takeoff/nesting?view=1d" },
  { text: "Ask me any time. You can drag me wherever you like." },
];

/** Puts a ring round an element for a few seconds. It waits for a page that is still loading. */
export function highlight(find: () => HTMLElement | undefined, tries = 20) {
  const el = find();
  if (!el) {
    if (tries > 0) setTimeout(() => highlight(find, tries - 1), 250);
    return;
  }
  el.scrollIntoView({ block: "nearest" });
  el.animate(
    [{ outline: "3px solid #f59e0b", outlineOffset: "3px" }, { outline: "3px solid #f59e0b", outlineOffset: "7px" }, { outline: "3px solid #f59e0b", outlineOffset: "3px" }],
    { duration: 1000, iterations: 4 },
  );
}

const visible = (el: HTMLElement) => el.getClientRects().length > 0;
export const byText = (text: string) => () =>
  [...document.querySelectorAll<HTMLElement>("main button, main a, button")].find((el) => visible(el) && el.textContent?.trim().startsWith(text));
export const byHref = (href: string) => () => [...document.querySelectorAll<HTMLElement>(`a[href="${href}"]`)].find(visible);
