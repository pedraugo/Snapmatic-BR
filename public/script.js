// Tile pyramid: tiles/{z}/{x}/{y}.jpg, 256px tiles, origin at top-left.
// Zoom 0-5 are the original tiles, 6-7 are upscaled from zoom 5, 8 is zoom 7 stretched.
const NATIVE_ZOOM = 7;
const MAX_ZOOM = 8;
const MAP_WIDTH = 68000; // map size in pixels at NATIVE_ZOOM
const MAP_HEIGHT = 88000;

const map = L.map("map", {
  crs: L.CRS.Simple,
  minZoom: 0,
  maxZoom: MAX_ZOOM,
  zoomSnap: 0.5,
  attributionControl: false,
});

const bounds = L.latLngBounds(
  map.unproject([0, MAP_HEIGHT], NATIVE_ZOOM),
  map.unproject([MAP_WIDTH, 0], NATIVE_ZOOM),
);

L.tileLayer("tiles/{z}/{x}/{y}.jpg", {
  tileSize: 256,
  minZoom: 0,
  maxNativeZoom: NATIVE_ZOOM,
  maxZoom: MAX_ZOOM,
  bounds,
  noWrap: true,
}).addTo(map);

map.fitBounds(bounds);
map.setMaxBounds(bounds.pad(0.25));
