// Tile pyramid: tiles/{z}/{x}/{y}.jpg, 256px tiles, origin at top-left.
// Zoom 0-5 are the original tiles, 6-7 are upscaled from zoom 5, 8 is zoom 7 stretched.
const NATIVE_ZOOM = 7;
const MAX_ZOOM = 8;
const MAP_WIDTH = 68000; // map size in pixels at NATIVE_ZOOM
const MAP_HEIGHT = 88000;

// Pin layers toggled from the toolbar. CARDS, MEDITATION, MAGAZINES, UNDERWATER, TREASURES,
// ANIMALS and RAMPS come from the files of the same name in assets/, loaded before this script.
// Each is a list of { name, lat, lon } in Leaflet's own coordinates for this map,
// the same ones a click event reports in `latlng`.
const PIN_LAYERS = {
  cards: { pins: CARDS, icon: "ph-cards" },
  meditation: { pins: MEDITATION, icon: "ph-barbell" },
  magazines: { pins: MAGAZINES, icon: "ph-book-bookmark" },
  underwater: { pins: UNDERWATER, icon: "ph-treasure-chest" },
  treasures: { pins: TREASURES, icon: "ph-anchor" },
  animals: { pins: ANIMALS, icon: "ph-paw-print" },
  ramps: { pins: RAMPS, icon: "ph-barricade" },
};

const map = L.map("map", {
  crs: L.CRS.Simple,
  minZoom: 0,
  maxZoom: MAX_ZOOM,
  zoomSnap: 0.5,
  zoomControl: false, // replaced by the toolbar buttons
  attributionControl: false,
});

const bounds = L.latLngBounds(
  map.unproject([0, MAP_HEIGHT], NATIVE_ZOOM),
  map.unproject([MAP_WIDTH, 0], NATIVE_ZOOM),
);

// On a high-density screen a tile drawn at 256px shows each of its pixels over several of the
// screen's, and looks soft. There each tile is drawn at half size instead, so every zoom asks
// for the tiles one level deeper, and the stretching past the native tiles starts one zoom sooner.
// Leaflet's own detectRetina does the first half only: it would ask for zoom 8 tiles, which
// do not exist, and hide the map at the last zoom.
const RETINA = L.Browser.retina;

L.tileLayer("tiles/{z}/{x}/{y}.jpg", {
  tileSize: RETINA ? 128 : 256,
  zoomOffset: RETINA ? 1 : 0,
  minZoom: 0,
  maxNativeZoom: RETINA ? NATIVE_ZOOM - 1 : NATIVE_ZOOM,
  maxZoom: MAX_ZOOM,
  bounds,
  noWrap: true,
}).addTo(map);

// The view the map was left at, remembered in this browser as { lat, lon, zoom }.
const VIEW_STORAGE_KEY = "snapmatic:view";
const maxBounds = bounds.pad(0.25);

function loadView() {
  try {
    const { lat, lon, zoom } = JSON.parse(localStorage.getItem(VIEW_STORAGE_KEY));

    if ([lat, lon, zoom].every(Number.isFinite) && maxBounds.contains([lat, lon])) {
      return { center: [lat, lon], zoom };
    }
  } catch {
    // Nothing stored yet, storage blocked or holding something else.
  }

  return null;
}

function saveView() {
  const { lat, lng } = map.getCenter();

  try {
    localStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify({ lat, lon: lng, zoom: map.getZoom() }));
  } catch {
    // Storage blocked or full: the map then opens on the whole map next time.
  }
}

// A first visit, or one with nothing usable stored, opens on the whole map.
const storedView = loadView();

if (storedView) {
  map.setView(storedView.center, storedView.zoom);
} else {
  map.fitBounds(bounds);
}

map.setMaxBounds(maxBounds);

// Saved from here on, not before: the opening view is not one the visitor chose.
map.on("moveend", saveView);

// Zoom buttons.
const zoomInButton = document.querySelector('[data-action="zoom-in"]');
const zoomOutButton = document.querySelector('[data-action="zoom-out"]');
const fitButton = document.querySelector('[data-action="fit"]');

const FIT_DURATION = 1; // seconds the map takes to fly back out to the whole map

zoomInButton.addEventListener("click", () => map.zoomIn());
zoomOutButton.addEventListener("click", () => map.zoomOut());
fitButton.addEventListener("click", () => map.flyToBounds(bounds, { duration: FIT_DURATION }));

function updateZoomButtons() {
  zoomInButton.disabled = map.getZoom() >= map.getMaxZoom();
  zoomOutButton.disabled = map.getZoom() <= map.getMinZoom();
}

map.on("zoomend", updateZoomButtons);
updateZoomButtons();

// Found pins, remembered in this browser as a list of "layer:lat,lon" keys.
const FOUND_STORAGE_KEY = "snapmatic:found";

function loadFound() {
  try {
    return new Set(JSON.parse(localStorage.getItem(FOUND_STORAGE_KEY)) || []);
  } catch {
    return new Set(); // storage blocked or holding something else: start empty
  }
}

function saveFound() {
  try {
    localStorage.setItem(FOUND_STORAGE_KEY, JSON.stringify([...found]));
  } catch {
    // Storage blocked or full: the progress then lasts only until the page closes.
  }
}

const found = loadFound();
const pinKey = (id, { lat, lon }) => `${id}:${lat},${lon}`;

// Pin layers.
function pinIcon(id, icon, isFound) {
  return L.divIcon({
    className: `pin pin--${id}${isFound ? " pin--found" : ""}`,
    html: `<i class="${isFound ? "ph ph-check" : `ph-fill ${icon}`}" aria-hidden="true"></i>`,
    iconSize: [30, 30],
  });
}

function addPins(id, { pins, icon }, group) {
  for (const pin of pins) {
    const key = pinKey(id, pin);
    const marker = L.marker([pin.lat, pin.lon]);

    // Found pins turn into a check mark and drop behind the ones still to find.
    const update = () => {
      marker.setIcon(pinIcon(id, icon, found.has(key)));
      marker.setZIndexOffset(found.has(key) ? -1000 : 0);
    };

    update();

    if (pin.name) {
      marker.bindTooltip(pin.name, {
        className: "pin-tooltip",
        direction: "top",
        offset: [0, -17],
      });
    }

    // Clicking a pin marks it as found, clicking it again unmarks it.
    marker.on("click", () => {
      if (!found.delete(key)) {
        found.add(key);
      }

      saveFound();
      update();
    });

    marker.addTo(group);
  }
}

// Layers switched on in the toolbar, remembered in this browser as a list of layer ids.
const LAYERS_STORAGE_KEY = "snapmatic:layers";

function loadShownLayers() {
  try {
    const ids = JSON.parse(localStorage.getItem(LAYERS_STORAGE_KEY));

    return Array.isArray(ids) ? ids : null;
  } catch {
    return null; // storage blocked or holding something else
  }
}

function saveShownLayers() {
  const ids = Object.keys(PIN_LAYERS).filter(
    (id) => document.querySelector(`[data-layer="${id}"]`).getAttribute("aria-pressed") === "true",
  );

  try {
    localStorage.setItem(LAYERS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage blocked or full: the toolbar then opens as index.html has it next time.
  }
}

// Nothing stored yet: each layer opens in the state index.html gives its button.
const shownLayers = loadShownLayers();

for (const [id, layer] of Object.entries(PIN_LAYERS)) {
  const button = document.querySelector(`[data-layer="${id}"]`);
  const group = L.layerGroup();

  if (shownLayers) {
    button.setAttribute("aria-pressed", String(shownLayers.includes(id)));
  }

  if (button.getAttribute("aria-pressed") === "true") {
    group.addTo(map);
  }

  button.addEventListener("click", () => {
    const show = button.getAttribute("aria-pressed") !== "true";

    button.setAttribute("aria-pressed", String(show));
    saveShownLayers();

    if (show) {
      group.addTo(map);
    } else {
      group.remove();
    }
  });

  addPins(id, layer, group);
}

// Layer tooltips. The layer cells sit in a list that scrolls, and style.css pins their tooltips to
// the window so the list does not clip them: it needs to be told where each cell is on screen.
const layerList = document.querySelector(".toolbar__layers");

function placeLayerTooltips() {
  for (const button of layerList.querySelectorAll(".toolbar__button")) {
    const cell = button.getBoundingClientRect();

    button.style.setProperty("--tooltip-top", `${cell.top + cell.height / 2}px`);
    button.style.setProperty("--tooltip-left", `${cell.right}px`);
  }
}

// The toolbar fades out its last few pixels while layer cells are hidden below, as a hint to scroll.
// A cell cut by a sliver does not count: it is still plainly there.
const HIDDEN_SLIVER = 8;

function markHiddenLayers() {
  const hidden = layerList.scrollHeight - layerList.clientHeight - layerList.scrollTop;

  layerList.parentElement.toggleAttribute("data-more", hidden > HIDDEN_SLIVER);
}

function updateLayerList() {
  placeLayerTooltips();
  markHiddenLayers();
}

// The cells move when the list scrolls, and when the page is zoomed, which arrives as a resize.
layerList.addEventListener("scroll", updateLayerList, { passive: true });
window.addEventListener("resize", updateLayerList);
updateLayerList();

// Profile modal: how many pins of each layer have been found.
const profileDialog = document.querySelector("#profile");
const profileProgress = document.querySelector("#profile-progress");

function progressRow({ label, icon, color, count, total, isTotal }) {
  const percent = total ? Math.floor((count / total) * 100) : 0;
  const row = document.createElement("li");

  row.className = isTotal ? "progress progress--total" : "progress";
  row.style.setProperty("--bar", color);
  row.innerHTML = `
    <i class="ph ${icon}" aria-hidden="true"></i>
    <span class="progress__label"></span>
    <span class="progress__count">${count} / ${total}</span>
    <span class="progress__percent">${percent}%</span>
    <span class="progress__track" role="progressbar" aria-valuemin="0">
      <span class="progress__fill" style="width: ${total ? (count / total) * 100 : 0}%"></span>
    </span>`;

  row.querySelector(".progress__label").textContent = label;

  const track = row.querySelector(".progress__track");

  track.setAttribute("aria-label", label);
  track.setAttribute("aria-valuemax", total);
  track.setAttribute("aria-valuenow", count);

  return row;
}

function renderProgress() {
  const rows = Object.entries(PIN_LAYERS).map(([id, { pins, icon }]) => ({
    label: document.querySelector(`[data-layer="${id}"]`).getAttribute("aria-label"),
    icon,
    color: `var(--pin-${id})`,
    count: pins.filter((pin) => found.has(pinKey(id, pin))).length,
    total: pins.length,
  }));

  const total = {
    label: "Progresso total",
    icon: "ph-map-trifold",
    color: "linear-gradient(90deg, var(--accent-stops))",
    count: rows.reduce((sum, row) => sum + row.count, 0),
    total: rows.reduce((sum, row) => sum + row.total, 0),
    isTotal: true,
  };

  profileProgress.replaceChildren(...[total, ...rows].map(progressRow));
}

// Trophies modal: the PS5 list, TROPHIES, from assets/trophies.js.
const trophiesDialog = document.querySelector("#trophies");
const trophiesSummary = document.querySelector("#trophies-summary");
const trophiesList = document.querySelector("#trophies-list");

// The grades from the rarest down, each with the name it goes by in Portuguese.
const TROPHY_GRADES = { platinum: "Platina", gold: "Ouro", silver: "Prata", bronze: "Bronze" };

function trophyRow({ name, grade, description, hidden }) {
  const row = document.createElement("li");

  row.className = `trophy trophy--${grade}`;
  row.innerHTML = `
    <i class="ph-fill ph-trophy" aria-hidden="true"></i>
    <span class="trophy__name"></span>
    <span class="trophy__grade">${TROPHY_GRADES[grade]}</span>
    <p class="trophy__description"></p>`;

  row.querySelector(".trophy__name").textContent = name;
  row.querySelector(".trophy__description").textContent = description;

  if (hidden) {
    const tag = document.createElement("span");

    tag.className = "trophy__tag";
    tag.textContent = "Oculto";
    row.querySelector(".trophy__name").append(tag);
  }

  return row;
}

function renderTrophies() {
  // The list never changes, so it is written once, the first time the modal opens.
  if (trophiesList.childElementCount) {
    return;
  }

  const total = document.createElement("span");

  total.textContent = `${TROPHIES.length} troféus`;

  const grades = Object.entries(TROPHY_GRADES).map(([grade, label]) => {
    const count = TROPHIES.filter((trophy) => trophy.grade === grade).length;
    const item = document.createElement("span");

    item.className = `trophy--${grade}`;
    item.innerHTML = `<i class="ph-fill ph-trophy" aria-hidden="true"></i>${count} ${label}`;

    return item;
  });

  trophiesSummary.replaceChildren(total, ...grades);
  trophiesList.replaceChildren(...TROPHIES.map(trophyRow));
}

// Navbar. Mapa is the view on screen until the trophies or the profile open over it.
const mapTab = document.querySelector('[data-action="map"]');
const trophiesTab = document.querySelector('[data-action="trophies"]');
const shareTab = document.querySelector('[data-action="share"]');
const profileTab = document.querySelector('[data-action="profile"]');

function setCurrentTab(current) {
  for (const tab of [mapTab, trophiesTab, profileTab]) {
    if (tab === current) {
      tab.setAttribute("aria-current", "page");
    } else {
      tab.removeAttribute("aria-current");
    }
  }
}

// Mapa is already on screen whenever it can be clicked, so it goes back to the whole map.
mapTab.addEventListener("click", () => map.fitBounds(bounds));

trophiesTab.addEventListener("click", () => {
  renderTrophies();
  trophiesDialog.showModal();
  setCurrentTab(trophiesTab);
});

profileTab.addEventListener("click", () => {
  renderProgress();
  profileDialog.showModal();
  setCurrentTab(profileTab);
});

for (const dialog of [trophiesDialog, profileDialog]) {
  // A click that lands on the dialog element itself is a click on the backdrop.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });

  dialog.addEventListener("close", () => setCurrentTab(mapTab));
}

// Share: the system share sheet where the browser has one, the clipboard elsewhere.
const shareLabel = shareTab.querySelector(".navbar__label");
const shareLabelText = shareLabel.textContent;
let shareLabelTimer;

function flashShareLabel(text) {
  shareLabel.textContent = text;
  clearTimeout(shareLabelTimer);
  shareLabelTimer = setTimeout(() => {
    shareLabel.textContent = shareLabelText;
  }, 2000);
}

shareTab.addEventListener("click", async () => {
  const url = location.href;

  if (navigator.share) {
    try {
      await navigator.share({ title: document.title, url });
      return;
    } catch (error) {
      if (error.name === "AbortError") {
        return; // share sheet closed without choosing
      }
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    flashShareLabel("Link copiado");
  } catch {
    prompt("Copie o link:", url); // clipboard blocked: let the link be copied by hand
  }
});
