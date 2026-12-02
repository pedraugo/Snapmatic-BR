// Tile pyramid: tiles/{z}/{x}/{y}.jpg, 256px tiles, origin at top-left.
// Zoom 0-5 are the original tiles, 6-7 are upscaled from zoom 5, 8 is zoom 7 stretched.
const NATIVE_ZOOM = 7;
const MAX_ZOOM = 8;
const MAP_WIDTH = 68000; // map size in pixels at NATIVE_ZOOM
const MAP_HEIGHT = 88000;

// Pin layers toggled from the toolbar. CARDS, MEDITATION, MAGAZINES, UNDERWATER, TREASURES,
// ANIMALS, RAMPS, METEORITES and FLAMINGOS come from the files of the same name in assets/, loaded
// before this script.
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
  meteorites: { pins: METEORITES, icon: "ph-meteor" },
  flamingos: { pins: FLAMINGOS, icon: "ph-pill" },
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

// The place a link from Compartilhar names, as ?lat=&lon=&zoom= in the address, or null when the
// address names none.
function sharedView() {
  const address = new URLSearchParams(location.search);
  const [lat, lon, zoom] = ["lat", "lon", "zoom"].map((key) =>
    address.get(key) ? Number(address.get(key)) : NaN,
  );

  if ([lat, lon, zoom].every(Number.isFinite) && maxBounds.contains([lat, lon])) {
    return { center: [lat, lon], zoom };
  }

  return null;
}

// A shared place comes before the view remembered. A first visit, or one with nothing usable
// stored, opens on the whole map.
const openingView = sharedView() ?? loadView();

if (openingView) {
  map.setView(openingView.center, openingView.zoom);
} else {
  map.fitBounds(bounds);
}

map.setMaxBounds(maxBounds);

// Saved from here on, not before: the opening view is not one the visitor chose.
map.on("moveend", saveView);

// Place names over the map, REGIONS from assets/regions.js, in three sizes by level: counties and
// the largest regions, then cities, towns and islands, then districts. Each level shows across a
// band of zooms, so the map names the large places from afar and the small ones up close. Where two
// names would overlap, the larger place keeps its name and the other waits for a closer zoom. They
// sit in a pane of their own, over the tiles and under the pins, and take no clicks.
const REGION_ZOOMS = { 1: [0, 1], 2: [1.5, 4.5], 3: [3.5, MAX_ZOOM] };
const REGION_GAP = 6; // pixels kept clear around a name

map.createPane("regions");
map.getPane("regions").style.zIndex = 450; // over the tiles (200), under the pins (600)
map.getPane("regions").style.pointerEvents = "none";

// Larger places first: they are placed first, and win where names meet.
const regionLabels = [...REGIONS]
  .sort((a, b) => a.level - b.level)
  .map(({ name, level, lat, lon }) => {
    const label = L.marker([lat, lon], {
      pane: "regions",
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: `region region--${level}`,
        html: "<span></span>",
        iconSize: null,
      }),
    });

    label.level = level;
    label.name = name;

    return label;
  });

function updateRegions() {
  const zoom = map.getZoom();
  const taken = [];

  for (const label of regionLabels) {
    const [from, to] = REGION_ZOOMS[label.level] ?? REGION_ZOOMS[3];

    if (zoom < from || zoom > to) {
      label.remove();
      continue;
    }

    if (!map.hasLayer(label)) {
      label.addTo(map);
      // One word to a line: "Leonard County" stacks as "Leonard" over "County".
      label.getElement().firstChild.textContent = label.name.replaceAll(" ", "\n");
    }

    const element = label.getElement();
    const box = element.firstChild.getBoundingClientRect();
    const clear = taken.every(
      (other) =>
        box.right + REGION_GAP < other.left ||
        box.left - REGION_GAP > other.right ||
        box.bottom + REGION_GAP < other.top ||
        box.top - REGION_GAP > other.bottom,
    );

    // A name that would overlap one placed before it stays out of sight, but in the page, so its
    // size is known again at the next zoom.
    element.style.visibility = clear ? "" : "hidden";

    if (clear) {
      taken.push(box);
    }
  }
}

map.on("zoomend", updateRegions);
updateRegions();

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

// Theme. The page follows the device until the theme button is pressed. From then on the choice is
// remembered in this browser, as "light" or "dark", and index.html puts it back before the first
// paint. style.css reads it from data-theme on the root.
const THEME_STORAGE_KEY = "snapmatic:theme";
const themeButton = document.querySelector('[data-action="theme"]');
const statusBars = document.querySelectorAll('meta[name="theme-color"]');
const deviceIsDark = matchMedia("(prefers-color-scheme: dark)");

function loadTheme() {
  try {
    const theme = localStorage.getItem(THEME_STORAGE_KEY);

    return theme === "light" || theme === "dark" ? theme : null;
  } catch {
    return null; // storage blocked: follow the device
  }
}

let chosenTheme = loadTheme();

// The theme on screen: the one chosen, or the device's while none is.
function currentTheme() {
  return chosenTheme ?? (deviceIsDark.matches ? "dark" : "light");
}

// The status bar, in the installed app and in the browsers that colour theirs, takes the colour of
// what is under it in the theme on screen: the map's ocean on the map and on Compartilhar, and the
// page's own background on the pages shown in the map's place, Notícias, Troféus and Perfil.
// index.html names the ocean for each of the device's themes, and here both are given the colour
// on screen, so a chosen theme wins over the device's.
function updateStatusBar() {
  const page = document.querySelector(".page:not([hidden])");
  const colour = page
    ? getComputedStyle(page).backgroundColor
    : getComputedStyle(document.documentElement).getPropertyValue("--map-ocean").trim();

  for (const bar of statusBars) {
    bar.content = colour;
  }
}

// A page changes colour at the width where it becomes a framed panel, as style.css has it.
matchMedia("(min-width: 768px)").addEventListener("change", updateStatusBar);

// The button offers the other theme: the moon while the page is light, the sun while it is dark.
function updateTheme() {
  const isDark = currentTheme() === "dark";
  const label = isDark ? "Tema claro" : "Tema escuro";

  if (chosenTheme) {
    document.documentElement.dataset.theme = chosenTheme;
  }

  updateStatusBar();

  themeButton.querySelector("i").className = isDark ? "ph ph-sun" : "ph ph-moon";
  themeButton.dataset.tooltip = label;
  themeButton.setAttribute("aria-label", label);
}

themeButton.addEventListener("click", () => {
  chosenTheme = currentTheme() === "dark" ? "light" : "dark";

  try {
    localStorage.setItem(THEME_STORAGE_KEY, chosenTheme);
  } catch {
    // Storage blocked or full: the theme then lasts only until the page closes.
  }

  updateTheme();
});

// While no theme is chosen the page follows the device, so the button follows it too.
deviceIsDark.addEventListener("change", updateTheme);
updateTheme();

// Progress, remembered in this browser as two lists: the pins found, as "layer:lat,lon" keys, and
// the trophies earned, by name.
const FOUND_STORAGE_KEY = "snapmatic:found";
const EARNED_STORAGE_KEY = "snapmatic:trophies";

function loadSet(key) {
  try {
    return new Set(JSON.parse(localStorage.getItem(key)) || []);
  } catch {
    return new Set(); // storage blocked or holding something else: start empty
  }
}

function saveSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    // Storage blocked or full: the progress then lasts only until the page closes.
  }
}

const found = loadSet(FOUND_STORAGE_KEY);
const earned = loadSet(EARNED_STORAGE_KEY);
const pinKey = (id, { lat, lon }) => `${id}:${lat},${lon}`;

// Pin layers.
function pinIcon(id, icon, isFound) {
  return L.divIcon({
    className: `pin pin--${id}${isFound ? " pin--found" : ""}`,
    // The blip is drawn on an inner box: Leaflet moves the outer one into place, and the inner one
    // can then swell as it appears without being thrown off its point.
    html: `<span class="blip"><i class="${isFound ? "ph ph-check" : `ph-fill ${icon}`}" aria-hidden="true"></i></span>`,
    iconSize: [28, 28],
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
        offset: [0, -16],
      });
    }

    const toggle = () => {
      if (!found.delete(key)) {
        found.add(key);
      }

      saveSet(FOUND_STORAGE_KEY, found);
      update();
    };

    // A click on the pin opens its popup, built afresh each time so it shows the pin as it is now.
    // The tooltip steps aside while the popup is open: the popup already carries the name.
    marker.bindPopup(() => pinPopup(id, pin, found.has(key), toggle, marker), {
      className: "pin-popup",
      closeButton: false,
      // One width on every screen: centred on a 375px phone, it still clears the toolbar.
      minWidth: 240,
      maxWidth: 240,
      offset: [0, -12],
      autoPan: false, // the map is centred below instead
    });

    // As the popup opens the map glides to put pin and popup together in the middle of the screen.
    marker.on("popupopen", ({ popup }) => {
      marker.closeTooltip();

      const point = map.project(marker.getLatLng());
      const height = popup.getElement().offsetHeight;

      map.panTo(map.unproject(point.subtract([0, height / 2])));
    });

    marker.addTo(group);
  }
}

// Pin popup. Every pin's popup gives its name, its category, where it lies, and the buttons Fechar
// and Item obtido. A card's name reads "Series card: Name (Tier)", as "Nine1Nine card: Moon (Gold)":
// the name goes in the title, series and tier make its category. Any other pin's category is its
// layer. A pin may carry a description of where exactly it lies; until the data has one, the popup
// says so. A card may also carry what a pawn shop pays for it and a picture of it: the popup shows
// each where the data has it, the price under the category and the picture above the name.
function pinParts(id, fullName) {
  const layer = document.querySelector(`[data-layer="${id}"]`).getAttribute("aria-label");
  const at = id === "cards" ? fullName.lastIndexOf(" card: ") : -1;

  if (at === -1) {
    return { title: fullName, category: layer };
  }

  const series = fullName.slice(0, at);
  const rest = fullName.slice(at + " card: ".length);
  const tier = rest.match(/^(.*) \(([^)]+)\)$/);

  return tier
    ? { title: tier[1], category: `${series} · ${tier[2]}` }
    : { title: rest, category: series };
}

function pinPopup(id, pin, isFound, toggle, marker) {
  const { title, category } = pinParts(id, pin.name || "Item");
  const content = document.createElement("div");

  content.innerHTML = `
    <div class="pin-popup__header">
      <img class="pin-popup__image" alt="" loading="lazy" hidden />
      <div class="pin-popup__heading">
        <h2 class="pin-popup__title"></h2>
        <p class="pin-popup__category"></p>
        <p class="pin-popup__value" hidden>Vale <strong></strong> na loja de penhores</p>
      </div>
    </div>
    <p class="pin-popup__description"></p>
    <div class="pin-popup__actions">
      <button type="button" class="pin-popup__button" data-popup="close">Fechar</button>
      <button type="button" class="pin-popup__button pin-popup__button--primary"
        data-popup="found" aria-pressed="${isFound}">
        <i class="${isFound ? "ph-fill" : "ph"} ph-check-circle" aria-hidden="true"></i>
        <span>${isFound ? "Obtido" : "Item obtido"}</span>
      </button>
    </div>`;

  content.querySelector(".pin-popup__title").textContent = title;
  content.querySelector(".pin-popup__category").textContent = category;
  content.querySelector(".pin-popup__description").textContent =
    pin.description || "Ainda não há uma descrição de onde fica este item.";

  // The price, in the game's dollars and written as Brazil writes numbers: $4.800.
  if (Number.isFinite(pin.value)) {
    const value = content.querySelector(".pin-popup__value");

    value.querySelector("strong").textContent = `$${pin.value.toLocaleString("pt-BR")}`;
    value.hidden = false;
  }

  // The picture. One that does not load leaves the popup as it is without it.
  if (pin.image) {
    const image = content.querySelector(".pin-popup__image");

    image.addEventListener("error", () => {
      image.hidden = true;
    });
    image.alt = `Carta ${title}`;
    image.src = pin.image;
    image.hidden = false;
  }

  content.querySelector('[data-popup="close"]').addEventListener("click", () => {
    marker.closePopup();
  });

  // Item obtido marks the item as found, or unmarks it, and the popup closes.
  content.querySelector('[data-popup="found"]').addEventListener("click", () => {
    marker.closePopup();
    toggle();
  });

  return content;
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

// Every layer's pins hang from this one group, so a view without pins takes them all off at once.
// Pins that crowd each other gather into one bubble showing how many there are, which keeps the map
// light with hundreds of pins on: only the bubbles and the pins standing alone are drawn, and never
// more than maxShown() of them on screen: 50 on a phone or tablet, 100 on a computer. Each zoom has its own reach, the distance in pixels within
// which pins gather: wide from afar, almost none up close, where pins stand alone. Should the screen
// still show more than maxShown(), that zoom's reach widens until it does not. A bubble opens with a
// click, and at the closest zoom fans its pins out.
// A phone or tablet is told apart by its touch screen, or by a narrow one: it draws fewer at once.
const SHOWN_ON_MOBILE = 50;
const SHOWN_ON_COMPUTER = 100;
const isMobile = matchMedia("(pointer: coarse), (max-width: 1023px)");

function maxShown() {
  return isMobile.matches ? SHOWN_ON_MOBILE : SHOWN_ON_COMPUTER;
}
const CLUSTER_UNTIL = 6; // from this zoom on, pins stand alone unless the screen is too crowded
const clusterReach = {}; // the reach each zoom has grown to

function reachAt(zoom) {
  return clusterReach[zoom] ?? (zoom < CLUSTER_UNTIL ? 48 : 1);
}

const pinsGroup = L.markerClusterGroup({
  maxClusterRadius: reachAt,
  showCoverageOnHover: false,
  spiderfyOnMaxZoom: true,
  iconCreateFunction(cluster) {
    const count = cluster.getChildCount();
    const size = count < 10 ? "small" : count < 100 ? "medium" : "large";

    return L.divIcon({
      className: `pin-cluster pin-cluster--${size}`,
      html: `<span class="blip">${count}</span>`,
      iconSize: { small: [32, 32], medium: [38, 38], large: [44, 44] }[size],
    });
  },
}).addTo(map);

// The layers switched on, kept here so the group can be built again with a wider reach.
const groupsShown = new Set();

// How many pins and bubbles are drawn within the map's frame.
function countShown() {
  const frame = map.getContainer().getBoundingClientRect();

  return [...map.getPane("markerPane").querySelectorAll(".pin, .pin-cluster")].filter((item) => {
    const box = item.getBoundingClientRect();

    return (
      box.right > frame.left &&
      box.left < frame.right &&
      box.bottom > frame.top &&
      box.top < frame.bottom
    );
  }).length;
}

// Widens this zoom's reach until the screen shows maxShown() pins and bubbles at most. Left alone
// while a popup is open: building the group again would close it.
const REACH_GROWTH = 1.6;
const REACH_MOST = 600; // pixels; past this a bubble would gather half the screen

function capShown() {
  if (!map.hasLayer(pinsGroup) || document.querySelector(".leaflet-popup")) {
    return;
  }

  const zoom = map.getZoom();

  while (countShown() > maxShown() && reachAt(zoom) < REACH_MOST) {
    clusterReach[zoom] = Math.min(REACH_MOST, Math.max(24, reachAt(zoom) * REACH_GROWTH));
    pinsGroup.clearLayers();

    for (const group of groupsShown) {
      pinsGroup.addLayer(group);
    }
  }
}

map.on("moveend", capShown);

for (const [id, layer] of Object.entries(PIN_LAYERS)) {
  const button = document.querySelector(`[data-layer="${id}"]`);
  const group = L.layerGroup();

  // The pins go in first: the cluster group takes the markers a layer holds when it is added, and
  // does not hear of markers added to the layer after.
  addPins(id, layer, group);

  if (shownLayers) {
    button.setAttribute("aria-pressed", String(shownLayers.includes(id)));
  }

  if (button.getAttribute("aria-pressed") === "true") {
    groupsShown.add(group);
    pinsGroup.addLayer(group);
  }

  button.addEventListener("click", () => {
    const show = button.getAttribute("aria-pressed") !== "true";

    button.setAttribute("aria-pressed", String(show));
    saveShownLayers();

    if (show) {
      groupsShown.add(group);
      pinsGroup.addLayer(group);
      capShown();
    } else {
      groupsShown.delete(group);
      pinsGroup.removeLayer(group);
    }
  });
}

capShown();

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

// Profile page: the player's name, a gauge of the whole game, then how many pins of each layer have
// been found and how many trophies earned.
const NAME_STORAGE_KEY = "snapmatic:name";
const profileName = document.querySelector("#profile-name");

try {
  profileName.value = localStorage.getItem(NAME_STORAGE_KEY) || "";
} catch {
  // Storage blocked: the box starts empty.
}

// Saved as it is typed, so there is no button to press.
profileName.addEventListener("input", () => {
  try {
    localStorage.setItem(NAME_STORAGE_KEY, profileName.value);
  } catch {
    // Storage blocked or full: the name then lasts only until the page closes.
  }

  updateShareProfile();
});

// The console the player plays on, "ps" or "xbox", or none; kept in this browser like the name.
const CONSOLE_STORAGE_KEY = "snapmatic:console";
const CONSOLES = { ps: "PlayStation", xbox: "Xbox" };
const profileConsole = document.querySelector("#profile-console");

try {
  const stored = localStorage.getItem(CONSOLE_STORAGE_KEY);

  profileConsole.value = stored in CONSOLES ? stored : "";
} catch {
  // Storage blocked: no console chosen.
}

profileConsole.addEventListener("change", () => {
  try {
    localStorage.setItem(CONSOLE_STORAGE_KEY, profileConsole.value);
  } catch {
    // Storage blocked or full: the choice then lasts only until the page closes.
  }
});

// Sharing the profile. The link carries the profile itself, as JSON in ?data=:
//   {"name":"Lucia","console":"ps","cards":120,"meditation":3,…,"trophies":12}
// with how many pins of each layer are found, by layer id, and how many trophies are earned. The
// JSON goes in base64url, which keeps the link short and free of escapes: /profile?data=eyJuYW1l…
// It hides nothing, anyone can decode it, and it is not meant to. A profile needs a name to be
// shared, so whoever opens it knows whose it is.
const DATA_PARAM = "data";
const NAME_MAX = 32;
const profileShare = document.querySelector("#profile-share");
const profileLink = document.querySelector("#profile-link");
const profileCopy = document.querySelector("#profile-copy");
const profileSend = document.querySelector("#profile-send");
const profileShareNote = document.querySelector("#profile-share-note");

// The visitor's own profile, as the link carries it.
function ownProfileData() {
  const data = { name: profileName.value.trim().slice(0, NAME_MAX) };

  if (profileConsole.value in CONSOLES) {
    data.console = profileConsole.value;
  }

  for (const [id, { pins }] of Object.entries(PIN_LAYERS)) {
    data[id] = pins.filter((pin) => found.has(pinKey(id, pin))).length;
  }

  data.trophies = TROPHIES.filter((trophy) => earned.has(trophy.name)).length;

  return data;
}

// Text to base64url and back, through UTF-8, so a name with accents survives the trip.
function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);

  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function fromBase64Url(code) {
  const base64 = code.replaceAll("-", "+").replaceAll("_", "/");
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function ownProfileLink() {
  const url = new URL(SITE_PATH + "profile", location.origin);

  url.searchParams.set(DATA_PARAM, toBase64Url(JSON.stringify(ownProfileData())));

  return url.href;
}

// The link box at the foot of the profile: the link and the WhatsApp message that carries it, kept
// up to date with the name, the console and the progress. With no name there is nothing to share.
function updateShareProfile() {
  const name = profileName.value.trim();

  profileShareNote.hidden = Boolean(name);
  profileCopy.disabled = !name;
  profileSend.setAttribute("aria-disabled", String(!name));

  if (!name) {
    profileLink.value = "";
    profileSend.removeAttribute("href");
    return;
  }

  const link = ownProfileLink();
  const message = `Veja o progresso de ${name} em GTA 6 no Snapmatic\n\n${link}`;

  profileLink.value = link;
  profileSend.href = `https://wa.me/?text=${encodeURIComponent(message)}`;
}

profileConsole.addEventListener("change", updateShareProfile);

// Copiar: the link goes to the clipboard, and the button says so for a moment.
const PROFILE_COPIED_FOR = 2000; // milliseconds
let profileCopiedTimer;

profileCopy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(profileLink.value);
  } catch {
    // No clipboard here, or no leave to write to it: the link is selected, ready to copy by hand.
    profileLink.select();
    return;
  }

  profileCopy.textContent = "Copiado";
  clearTimeout(profileCopiedTimer);
  profileCopiedTimer = setTimeout(() => {
    profileCopy.textContent = "Copiar";
  }, PROFILE_COPIED_FOR);
});

// A press on the link selects all of it.
profileLink.addEventListener("focus", () => profileLink.select());

// No call here as the page loads: the link needs the site's address, worked out further down, and
// renderProgress writes it each time the profile opens. Until then index.html has the box off.

// Someone else's profile, from ?data= in the address: null when there is none, { invalid: true }
// when it cannot be read. Only what is expected is taken from it, every count a whole number
// between none and all there are, so a link cannot show more than the game holds.
function sharedProfile() {
  const raw = new URLSearchParams(location.search).get(DATA_PARAM);

  if (raw === null) {
    return null;
  }

  let data;

  // Base64url, or plain JSON as the first links carried it.
  try {
    data = JSON.parse(raw.trimStart().startsWith("{") ? raw : fromBase64Url(raw));
  } catch {
    return { invalid: true };
  }

  const name = typeof data?.name === "string" ? data.name.trim().slice(0, NAME_MAX) : "";

  if (!name) {
    return { invalid: true };
  }

  const count = (value, total) => Math.min(total, Math.max(0, Math.floor(Number(value)) || 0));
  const counts = {};

  for (const [id, { pins }] of Object.entries(PIN_LAYERS)) {
    counts[id] = count(data[id], pins.length);
  }

  counts.trophies = count(data.trophies, TROPHIES.length);

  return { name, console: CONSOLES[data.console] ?? null, counts };
}

const profileGauge = document.querySelector("#profile-gauge");
const profileProgress = document.querySelector("#profile-progress");

// The dial's arc is 100 units long, so the length filled is the percentage itself.
function renderGauge(count, total) {
  const percent = total ? (count / total) * 100 : 0;

  profileGauge.setAttribute("aria-valuemax", total);
  profileGauge.setAttribute("aria-valuenow", count);
  profileGauge.querySelector(".gauge__value").setAttribute("stroke-dasharray", `${percent} 100`);
  profileGauge.querySelector(".gauge__percent").textContent = `${Math.floor(percent)}%`;
  profileGauge.querySelector(".gauge__count").textContent = `${count} / ${total}`;
}

function progressRow({ label, icon, color, count, total }) {
  const percent = total ? Math.floor((count / total) * 100) : 0;
  const row = document.createElement("li");

  row.className = "progress";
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

const profileTitle = document.querySelector("#profile-title");
const sharedBand = document.querySelector("#shared-profile");
const ownControls = document.querySelector("#own-profile");
const profileHint = document.querySelector("#profile-hint");

// The profile on screen: someone else's when the address carries one, the visitor's own otherwise.
function renderProgress() {
  const shared = sharedProfile();
  const showsShared = Boolean(shared && !shared.invalid);
  const counts = showsShared ? shared.counts : ownProfileData();

  sharedBand.hidden = !shared;
  ownControls.hidden = showsShared;
  profileHint.hidden = showsShared;
  profileShare.hidden = showsShared;

  // The link carries the progress, so it is written again each time the profile opens.
  updateShareProfile();
  profileTitle.textContent = showsShared ? `Perfil de ${shared.name}` : "Perfil";

  if (shared) {
    const who = sharedBand.querySelector(".shared-profile__who");
    const title = sharedBand.querySelector(".shared-profile__title");

    if (shared.invalid) {
      title.textContent = "Link de perfil inválido";
      who.textContent = "Não foi possível ler este perfil compartilhado. Abaixo está o seu.";
    } else {
      title.textContent = "Perfil compartilhado";
      who.textContent = `Você está vendo o progresso de ${shared.name}${
        shared.console ? ` (${shared.console})` : ""
      }, não o seu.`;
    }
  }

  const rows = Object.entries(PIN_LAYERS).map(([id, { pins, icon }]) => ({
    label: document.querySelector(`[data-layer="${id}"]`).getAttribute("aria-label"),
    icon,
    color: `var(--pin-${id})`,
    count: counts[id],
    total: pins.length,
  }));

  rows.push({
    label: "Troféus",
    icon: "ph-trophy",
    color: "var(--grade-gold)",
    count: counts.trophies,
    total: TROPHIES.length,
  });

  renderGauge(
    rows.reduce((sum, row) => sum + row.count, 0),
    rows.reduce((sum, row) => sum + row.total, 0),
  );

  profileProgress.replaceChildren(...rows.map(progressRow));
}

// Trophies page: the PS5 list, TROPHIES, from assets/trophies.js.
const trophiesSummary = document.querySelector("#trophies-summary");
const trophiesList = document.querySelector("#trophies-list");

// The grades from the rarest down, each with the name it goes by in Portuguese.
const TROPHY_GRADES = { platinum: "Platina", gold: "Ouro", silver: "Prata", bronze: "Bronze" };

// How many of a list of trophies are earned.
function earnedCount(trophies) {
  return trophies.filter((trophy) => earned.has(trophy.name)).length;
}

// The summary above the list: a bar running from the trophies earned to all there are, and under it
// how many of each grade are earned.
function renderTrophySummary() {
  const count = earnedCount(TROPHIES);
  const total = TROPHIES.length;
  const progress = document.createElement("span");

  progress.className = "trophy-summary__progress";
  progress.innerHTML = `
    <span>${count}</span>
    <span class="progress__track" role="progressbar" aria-label="Troféus ganhos"
      aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${count}">
      <span class="progress__fill" style="width: ${total ? (count / total) * 100 : 0}%"></span>
    </span>
    <span>${total}</span>`;

  const grades = document.createElement("span");

  grades.className = "trophy-summary__grades";
  grades.replaceChildren(
    ...Object.entries(TROPHY_GRADES).map(([grade, label]) => {
      const trophies = TROPHIES.filter((trophy) => trophy.grade === grade);
      const item = document.createElement("span");

      // The class gives the icon its grade's colour, as on the rows of the list.
      item.className = `trophy--${grade}`;
      item.innerHTML = `<i class="ph-fill ph-trophy" aria-hidden="true"></i>${earnedCount(trophies)}/${trophies.length} ${label}`;

      return item;
    }),
  );

  trophiesSummary.replaceChildren(progress, grades);
}

// Hidden trophies start out masked, as on the console, and this button shows or masks them all.
// The choice is remembered in this browser, so the next visit opens the way this one was left.
const REVEAL_STORAGE_KEY = "snapmatic:reveal";
const revealButton = document.querySelector("#trophies-reveal");
const trophyRowUpdates = [];

function loadReveal() {
  try {
    return JSON.parse(localStorage.getItem(REVEAL_STORAGE_KEY)) === true;
  } catch {
    return false; // storage blocked or holding something else: start masked
  }
}

let hiddenRevealed = loadReveal();

// The button offers the opposite of what is on screen.
function updateRevealButton() {
  revealButton.querySelector("i").className = hiddenRevealed ? "ph ph-eye-slash" : "ph ph-eye";
  revealButton.querySelector("span").textContent = hiddenRevealed
    ? "Esconder ocultos"
    : "Mostrar ocultos";
}

revealButton.addEventListener("click", () => {
  hiddenRevealed = !hiddenRevealed;

  try {
    localStorage.setItem(REVEAL_STORAGE_KEY, JSON.stringify(hiddenRevealed));
  } catch {
    // Storage blocked or full: the choice then lasts only until the page closes.
  }

  updateRevealButton();

  for (const update of trophyRowUpdates) {
    update();
  }
});

updateRevealButton();

// The whole row is a button: clicking it marks the trophy as earned, clicking it again unmarks it.
function trophyRow({ name, grade, description, hidden }) {
  const row = document.createElement("li");

  row.className = `trophy trophy--${grade}`;
  row.innerHTML = `
    <button type="button" class="trophy__button">
      <i class="trophy__check" aria-hidden="true"></i>
      <i class="trophy__icon ph-fill ph-trophy" aria-hidden="true"></i>
      <span class="trophy__name"></span>
      <span class="trophy__grade">${TROPHY_GRADES[grade]}</span>
      <span class="trophy__description"></span>
    </button>`;

  const button = row.querySelector(".trophy__button");
  const title = row.querySelector(".trophy__name");
  const text = row.querySelector(".trophy__description");
  const check = row.querySelector(".trophy__check");

  const update = () => {
    const isEarned = earned.has(name);

    // A hidden trophy shows itself once revealed or earned. Until then it cannot be marked either:
    // there is no telling which trophy it is.
    const isMasked = Boolean(hidden) && !isEarned && !hiddenRevealed;

    title.textContent = isMasked ? "Troféu oculto" : name;
    text.textContent = isMasked ? "Use Mostrar ocultos para ver este troféu." : description;
    button.disabled = isMasked;
    button.setAttribute("aria-pressed", String(isEarned));
    check.className = `trophy__check ${isEarned ? "ph-fill ph-check-circle" : "ph ph-circle"}`;
  };

  button.addEventListener("click", () => {
    if (!earned.delete(name)) {
      earned.add(name);
    }

    saveSet(EARNED_STORAGE_KEY, earned);
    update();
    renderTrophySummary();
  });

  trophyRowUpdates.push(update);
  update();

  return row;
}

function renderTrophies() {
  // The rows are written once, the first time the page opens, and keep themselves up to date.
  if (trophiesList.childElementCount) {
    return;
  }

  renderTrophySummary();
  trophiesList.replaceChildren(...TROPHIES.map(trophyRow));
}

// News page: Rockstar's patch notes for GTA 6, NEWS from assets/news.js, newest first. Each is a
// card with its date, whether it is news or a title update, its title, a summary, its points and a
// link to the original. Written once, the first time the page opens.
const newsList = document.querySelector("#news-list");
const NEWS_DATE = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" });

function newsCard({ date, kind, version, title, description, items = [], url }) {
  const card = document.createElement("li");

  card.className = "news";
  card.innerHTML = `
    <p class="news__meta">
      <span class="news__kind"></span>
      <time class="news__date"></time>
    </p>
    <h3 class="news__title"></h3>
    <p class="news__description"></p>
    <ul class="news__items"></ul>
    <a class="news__link" target="_blank" rel="noopener">
      Ver as notas completas <i class="ph ph-arrow-square-out" aria-hidden="true"></i>
    </a>`;

  // Everything from the data goes in as text, never as markup.
  const isUpdate = kind === "update";

  card.querySelector(".news__kind").textContent = isUpdate
    ? `Atualização${version ? ` ${version}` : ""}`
    : "Notícia";
  card.querySelector(".news__kind").classList.toggle("news__kind--update", isUpdate);

  const time = card.querySelector(".news__date");

  time.dateTime = date;
  time.textContent = NEWS_DATE.format(new Date(`${date}T00:00:00Z`));
  card.querySelector(".news__title").textContent = title;
  card.querySelector(".news__description").textContent = description;

  const list = card.querySelector(".news__items");

  list.replaceChildren(
    ...items.map((item) => {
      const point = document.createElement("li");

      point.textContent = item;

      return point;
    }),
  );
  list.hidden = items.length === 0;

  const link = card.querySelector(".news__link");

  // Only a link to Rockstar's own sites is offered.
  if (/^https:\/\/([a-z0-9-]+\.)*rockstargames\.com\//.test(url ?? "")) {
    link.href = url;
  } else {
    link.remove();
  }

  return card;
}

function renderNews() {
  if (newsList.childElementCount) {
    return;
  }

  if (NEWS.length === 0) {
    const empty = document.createElement("li");

    empty.className = "news news--empty";
    empty.textContent = "Nenhuma notícia por enquanto.";
    newsList.replaceChildren(empty);
    return;
  }

  const newest = [...NEWS].sort((a, b) => b.date.localeCompare(a.date));

  newsList.replaceChildren(...newest.map(newsCard));
}

// Views. The navbar swaps what fills the screen above it, one view for each of its links:
//   map       the map with its toolbar and the pins of the layers switched on
//   share     the map alone, with no toolbar and no pins, and a pin standing in its middle
//   trophies  the trophies page, in place of the map
//   profile   the profile page, in place of the map
const mapElement = document.querySelector("#map");
const sharePin = document.querySelector(".share-pin");
const shareBar = document.querySelector(".share");
const shareLink = document.querySelector("#share-link");
const shareCopy = document.querySelector("#share-copy");
const shareSend = document.querySelector("#share-send");
const shareAddress = document.querySelector("#share-address");
const shareAddressText = document.querySelector("#share-address-text");
const toolbar = document.querySelector(".toolbar");
const tabs = document.querySelectorAll(".navbar__button");
const pages = {
  news: document.querySelector("#news"),
  trophies: document.querySelector("#trophies"),
  profile: document.querySelector("#profile"),
};

let currentView = "map";

// Every view but the map has an address of its own, /share, /trophies or /profile: a view can then
// be linked to, reloaded, and reached with the browser's back and forward buttons. Each is a page
// of its own on the server, share.html and the like, written by scripts/pages.mjs with its own link
// preview; all of them run this same script. Older links name the view as ?page=share and the like,
// and are moved over to the view's address as they open.
const PAGE_PARAM = "page";
const isView = (view) => [...tabs].some((tab) => tab.dataset.view === view && view !== "map");

// The folder the site lives in, from the address the page opened at: "/" on snapmatic.com.br.
const SITE_PATH = location.pathname.replace(/[^/]*$/, "");

// The view the address asks for: its last segment, with or without .html, or an older ?page=.
// Anything the navbar has no link for is the map.
function viewFromAddress() {
  const segment = location.pathname.slice(SITE_PATH.length).replace(/\.html$/, "");
  const older = new URLSearchParams(location.search).get(PAGE_PARAM);

  return isView(segment) ? segment : isView(older) ? older : "map";
}

// A page opened straight from the disk, at file://, cannot change its path: the browser refuses.
// There the view goes in ?page= instead, as it used to.
const VIEWS_IN_PATH = location.protocol !== "file:";

// The address of a view, everything else in the address kept as it is.
function pathOf(view, url = new URL(location.href)) {
  if (!VIEWS_IN_PATH) {
    if (view === "map") {
      url.searchParams.delete(PAGE_PARAM);
    } else {
      url.searchParams.set(PAGE_PARAM, view);
    }

    return url;
  }

  url.pathname = SITE_PATH + (view === "map" ? "" : view);
  url.searchParams.delete(PAGE_PARAM);

  return url;
}

// Writes the address, as a new entry in the history or in place of the current one. Should the
// browser refuse, the view still changes: only the address stays behind.
function setAddress(url, { replace = false } = {}) {
  try {
    history[replace ? "replaceState" : "pushState"](null, "", url);
  } catch {
    // The address could not be written.
  }
}

// On Compartilhar the address also names the place under the pin, so the link can be handed on:
//   /share?lat=-252.653&lon=84.909&zoom=5&name=Lucia
// lat and lon are the middle of the map, to the three decimals the pins are written in, and zoom is
// the map's. name is the one typed in on the profile, and is left out while there is none.
const SHARE_PARAMS = ["lat", "lon", "zoom", "name"];

// The address of a view, with the place under the pin on Compartilhar and none anywhere else. A
// shared profile's ?data= stays behind too: the navbar always leads to the visitor's own.
function addressOf(view) {
  const url = pathOf(view);

  url.searchParams.delete("data");

  for (const param of SHARE_PARAMS) {
    url.searchParams.delete(param);
  }

  if (view === "share") {
    const { lat, lon, zoom } = placeOnScreen();
    const name = profileName.value.trim();

    url.searchParams.set("lat", lat);
    url.searchParams.set("lon", lon);
    url.searchParams.set("zoom", zoom);

    if (name) {
      url.searchParams.set("name", name);
    }
  }

  return url;
}

// The place under the pin. Leaflet sets the map down on whole pixels, so a place the map was sent to
// reads back a hair off: -300 comes back as -300.031. While the map is within a pixel of the place
// the address names, that place is given as it is written there, and a link opened is the same link
// when handed on.
function placeOnScreen() {
  const { lat, lng } = map.getCenter();
  const zoom = map.getZoom();
  const named = sharedView();
  const pixel = 1 / 2 ** zoom; // what one pixel of the screen spans in the map's coordinates

  if (
    named &&
    named.zoom === zoom &&
    Math.abs(named.center[0] - lat) <= pixel &&
    Math.abs(named.center[1] - lng) <= pixel
  ) {
    return { lat: named.center[0], lon: named.center[1], zoom };
  }

  return { lat: Number(lat.toFixed(3)), lon: Number(lng.toFixed(3)), zoom };
}

// The share bar: the visitor's own link to the place on screen, and the WhatsApp message that
// carries it. The message opens with the profile's name when there is one. The link is the address
// with nothing in it but the view and the place: whatever else the address carries stays behind.
function updateShareBar() {
  const address = addressOf("share");
  const clean = new URL(address.pathname, address.origin);

  for (const param of SHARE_PARAMS) {
    if (address.searchParams.has(param)) {
      clean.searchParams.set(param, address.searchParams.get(param));
    }
  }

  const link = clean.href;
  const name = profileName.value.trim();
  const opening = name
    ? `O ${name} está compartilhando essa localização com você`
    : "Estou compartilhando essa localização com você";

  shareLink.value = link;
  shareSend.href = `https://wa.me/?text=${encodeURIComponent(`${opening}\n\n${link}`)}`;
}

// The address of the place under the pin, from PLACES in assets/map.js: the nearest landmark with a
// name or a street, as "Dominion Hotel, Shore Dr, Ocean Beach, Vice Beach", or, with none that
// close, the district of the nearest landmark of any kind, or null out at sea and in the wilds. The
// map's units are about 32 metres of the game: a landmark counts within about 100 metres, as gtadb's
// own geocoder has it, and a district within about 800.
const PLACE_RADIUS = 3.2;
const AREA_RADIUS = 25;

function addressAt(lat, lon) {
  let place = null;
  let placeDistance = PLACE_RADIUS ** 2;
  let area = null;
  let areaDistance = AREA_RADIUS ** 2;

  for (const candidate of PLACES) {
    const distance = (candidate.lat - lat) ** 2 + (candidate.lon - lon) ** 2;

    if ((candidate.name || candidate.street) && distance <= placeDistance) {
      place = candidate;
      placeDistance = distance;
    }

    if (candidate.area && distance <= areaDistance) {
      area = candidate.area;
      areaDistance = distance;
    }
  }

  if (place) {
    return [place.name, place.street, place.area].filter(Boolean).join(", ");
  }

  return area;
}

// The address line of the share bar, there only while the pin is on a place with one.
function updateShareAddress() {
  const { lat, lng } = map.getCenter();
  const address = addressAt(lat, lng);

  shareAddress.hidden = !address;
  shareAddressText.textContent = address ?? "";
  shareAddressText.title = address ?? "";
}

// Copiar: the link goes to the clipboard, and the button says so for a moment.
const COPIED_FOR = 2000; // milliseconds
let copiedTimer;

shareCopy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(shareLink.value);
  } catch {
    // No clipboard here, or no leave to write to it: the link is selected, ready to copy by hand.
    shareLink.select();
    return;
  }

  shareCopy.textContent = "Copiado";
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => {
    shareCopy.textContent = "Copiar";
  }, COPIED_FOR);
});

// A press on the link selects all of it.
shareLink.addEventListener("focus", () => shareLink.select());

function showView(view) {
  const showsMap = view === "map" || view === "share";

  currentView = view;
  mapElement.hidden = !showsMap;
  sharePin.hidden = view !== "share";
  shareBar.hidden = view !== "share";
  toolbar.hidden = view !== "map";

  for (const [name, page] of Object.entries(pages)) {
    page.hidden = name !== view;
  }

  // The map's ocean over the map, the background colour over a page.
  updateStatusBar();

  for (const tab of tabs) {
    if (tab.dataset.view === view) {
      tab.setAttribute("aria-current", "page");
    } else {
      tab.removeAttribute("aria-current");
    }
  }

  if (view === "news") {
    renderNews();
  }

  if (view === "trophies") {
    renderTrophies();
  }

  if (view === "profile") {
    renderProgress();
  }

  if (showsMap) {
    if (view === "map") {
      pinsGroup.addTo(map);
    } else {
      pinsGroup.remove();
    }

    // Out of sight, the map and the toolbar had no size: both measure themselves again.
    map.invalidateSize();
    updateLayerList();
  }

  // After the map has measured itself, so the bar's link names the place as it is on screen.
  if (view === "share") {
    updateShareBar();
    updateShareAddress();
  }
}

// The navbar's cells are links to the views' own pages. A plain click swaps the view in place,
// without loading the page again; one that asks for a new tab or window is left to the browser.
// Opened from the disk the views have no pages to go to, so every click is taken here.
for (const tab of tabs) {
  tab.addEventListener("click", (event) => {
    const view = tab.dataset.view;

    if (
      VIEWS_IN_PATH &&
      (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    ) {
      return;
    }

    event.preventDefault();

    // Mapa clicked while it is already on screen goes back to the whole map.
    if (view === "map" && currentView === "map") {
      map.fitBounds(bounds);
      return;
    }

    // A new history entry only when the view changes, so back never lands on the view it left. Perfil
    // pressed on someone else's profile is a change too: it leads to the visitor's own.
    if (view !== currentView || new URLSearchParams(location.search).has("data")) {
      setAddress(addressOf(view));
    }

    showView(view);

    // The entry was written before the map came on screen: now that it has measured itself, the
    // address is written again, to name the place exactly as the share bar does.
    if (view === "share") {
      setAddress(addressOf("share"), { replace: true });
    }
  });
}

// While Compartilhar is on screen the address follows the map, so it always names the place under
// the pin. The history entry is rewritten, not added to: moving the map is not a step to go back
// through.
map.on("moveend", () => {
  if (currentView === "share") {
    setAddress(addressOf("share"), { replace: true });
    updateShareBar();
  }
});

// The address follows the pin as the map moves, not only once it stops.
map.on("move", () => {
  if (currentView === "share") {
    updateShareAddress();
  }
});

// Back and forward move between the views already visited. Back on Compartilhar, the map returns
// to the place that entry's address names.
window.addEventListener("popstate", () => {
  const view = viewFromAddress();
  const place = sharedView();

  showView(view);

  if (view === "share" && place) {
    map.setView(place.center, place.zoom, { animate: false });
  }
});

// A link to a view opens on that view.
if (viewFromAddress() !== "map") {
  showView(viewFromAddress());
}

// Ver meu perfil leaves someone else's profile for the visitor's own, as a step back can undo.
document.querySelector("#shared-profile-back").addEventListener("click", () => {
  setAddress(addressOf("profile"));
  showView("profile");
});

// An older link, ?page=, is moved over to the view's address, with the rest of it as it came.
if (VIEWS_IN_PATH && new URLSearchParams(location.search).has(PAGE_PARAM)) {
  setAddress(pathOf(currentView), { replace: true });
}

// Compartilhar opened by a link that names no place: the address is completed with the place on
// screen. One that does name a place is left as it came, whoever's name it carries.
if (currentView === "share" && !sharedView()) {
  setAddress(addressOf("share"), { replace: true });
}
