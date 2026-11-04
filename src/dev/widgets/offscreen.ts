// TODO: Remove this development-only widget loader after lifecycle verification.
import { loadFixtureData } from "./loadFixtureData";

export { default as component } from "./FixtureContent.vue";
export function loadData(signal: AbortSignal) {
  return loadFixtureData("offscreen", signal);
}
