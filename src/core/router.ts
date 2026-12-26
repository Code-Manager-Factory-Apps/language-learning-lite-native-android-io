import type { NavigationPort, RouteId, ScreenContext, ScreenModule } from "./contracts";

export const ROUTES: ReadonlyArray<{ id: RouteId; label: string }> = [
  { id: "home", label: "Learn" },
  { id: "lesson", label: "Lesson" },
  { id: "dialogue", label: "Dialogue" },
  { id: "progress", label: "Progress" },
  { id: "review", label: "Review" },
  { id: "packs", label: "Phrase packs" },
  { id: "sharing", label: "Sharing" },
];

export function createNavigation(initial: RouteId = "home"): NavigationPort {
  const hashRoute = typeof window === "undefined" ? undefined : window.location.hash.slice(1);
  let route = ROUTES.some((candidate) => candidate.id === hashRoute) ? hashRoute as RouteId : initial;
  const listeners = new Set<(value: RouteId) => void>();
  return {
    current: () => route,
    go(value) {
      if (!ROUTES.some((candidate) => candidate.id === value)) return;
      if (route === value) return;
      route = value;
      if (typeof window !== "undefined") window.history.replaceState(null, "", `#${value}`);
      listeners.forEach((listener) => listener(route));
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

export function mountRouter(root: HTMLElement, services: Omit<ScreenContext, "root" | "route">, screens: Record<RouteId, ScreenModule>): () => void {
  let cleanup: (() => void) | undefined;
  const render = (route: RouteId) => {
    cleanup?.();
    root.replaceChildren();
    cleanup = screens[route].mount({ ...services, root, route });
  };
  const unsubscribe = services.navigation.subscribe(render);
  render(services.navigation.current());
  return () => { unsubscribe(); cleanup?.(); root.replaceChildren(); };
}
