// Shape of the build-time data Hugo's js.Build injects as "@params"
// (built in layouts/_partials/chaos-params.html from data/chaos.yaml; skin stylesheets, fonts
// and the guest fragment arrive as fingerprinted URLs).
declare module "@params" {
  export type SkinFont = { family: string; url: string; weight: string; style: string };
  export type Skin = {
    name: string; chance: number; css: string; fonts: SkinFont[];
    title: string; slate: string;
    guest: string; // URL of an HTML fragment appended to the status board while the skin is on; "" for none
  };
  export const skins: Skin[];
}
