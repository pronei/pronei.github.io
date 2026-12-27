// Shape of the build-time data Hugo's js.Build injects as "@params" into chaos.ts
// (built in layouts/_partials/chaos-params.html from data/chaos.yaml; skin stylesheets
// and fonts arrive as fingerprinted URLs). status-live.ts has its own "@params"
// (status-live-params.d.ts); tsc merges the two declarations, so each imports only its own name.
declare module "@params" {
  export type SkinFont = { family: string; url: string; weight: string; style: string };
  export type Skin = {
    name: string; chance: number; css: string; fonts: SkinFont[];
    title: string; slate: string;
    stations: boolean; // a page change names the tabs it passes
  };
  export const skins: Skin[];
}
