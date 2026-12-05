// Leaflet + the marker-cluster plugin. The plugin looks for a global `L`, so it is set here, and
// this module must be imported before "leaflet.markercluster" (ES modules run in import order).
import L from "leaflet";

window.L = L;

export default L;
