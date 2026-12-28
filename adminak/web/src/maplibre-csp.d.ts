/** The build of MapLibre that loads its worker from a URL instead of a blob:, as the console's CSP requires. */
declare module "maplibre-gl/dist/maplibre-gl-csp.js" {
  const maplibregl: typeof import("maplibre-gl");
  export default maplibregl;
}
