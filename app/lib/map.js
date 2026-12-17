import maplibregl from "maplibre-gl";
import { plan, byId } from "./plan";
import { STOPS } from "./stops";

/*
 * The 3D map of Seksyen 19, 51 and 51A. Only places the plan names are drawn (see scripts/build_geo.py).
 * It opens with a fly-in from above Petaling Jaya, then each tour stop moves the camera to its subject: the roads listed
 * for upgrade flow, the station areas breathe, the health hub rises, and a pulse marks what the stop is about.
 * Used by the resident app's tour and by the landing page's fly-over. Everything holds still under reduced motion.
 */

const THEME_HEX = { zoning: "#EE7FB0", roads: "#3D6FF5", wifi: "#2FB5AC", parks: "#4FAF3B", economy: "#F08A2E" };
const HEALTH = "#E2553C";
const ACCENT = "#2F6BFF";
// The basemap and the colours drawn over it, by day and by night. The plan's own colours stay the same in both.
const LOOK = {
  light: {
    basemap: "https://tiles.openfreemap.org/styles/positron",
    light: { color: "#ffffff", intensity: 0.32 },
    sky: { "sky-color": "#cfe0ff", "horizon-color": "#f4f7ff", "fog-color": "#f4f7ff" },
    buildings: ["#f3f4f1", "#e2e6ee", "#cdd5e4", "#b8c3da"],
    ink: "#15213A", accent: ACCENT, roads: THEME_HEX.roads, casing: "#ffffff", halo: "#ffffff", buildingOpacity: 0.92,
  },
  dark: {
    basemap: "https://tiles.openfreemap.org/styles/dark",
    light: { color: "#cdd8ff", intensity: 0.22 },
    sky: { "sky-color": "#0b111c", "horizon-color": "#1b2333", "fog-color": "#121722" },
    buildings: ["#262b33", "#2f3541", "#3a4252", "#475165"],
    ink: "#c9d4ea", accent: "#5b93ff", roads: "#6f9dff", casing: "#0d1220", halo: "#141414", buildingOpacity: 0.86,
  },
};
const currentLook = () => (document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
// Line dash patterns played in turn so the upgraded roads look like they're moving.
const DASHES = [
  [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
  [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5],
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

/**
 * @param {HTMLElement} container
 * @param {object} geo the plan's GeoJSON (public/geo.json)
 * @param {(index: number) => void} selectStop called when a pin for a stop is tapped
 * @param {(figure: any) => void} browse called to open one of the council's maps
 * @param {() => void} onFailure called when the basemap can't load
 * @param {{ inset?: () => {top: number, right: number, bottom: number, left: number}, intro?: boolean, still?: boolean }} [options]
 *   still: a scroll-driven slideshow. The map ignores the wheel and touch, so it never interrupts scrolling; pins still work.
 */
export function mountMap(container, geo, selectStop, browse, onFailure, options = {}) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stop = 0,
    drift = null,
    loop = null,
    mapReady = false,
    destroyed = false,
    pulseAt = null,
    look = currentLook(),
    everLoaded = false;
  const map = new maplibregl.Map({
    container,
    style: LOOK[look].basemap,
    // Start high above Petaling Jaya, looking straight down; the fly-in tilts into the first stop.
    center: [101.62, 3.11],
    zoom: options.intro === false || reduceMotion ? 13.2 : 11.2,
    pitch: options.intro === false || reduceMotion ? 50 : 0,
    bearing: options.intro === false || reduceMotion ? -18 : -70,
    // The wheel always scrolls the page, so there is no "Ctrl + scroll to zoom" prompt. Zoom with the buttons, a
    // double-click or a pinch. On touch screens one finger scrolls the page and two move the map.
    interactive: !options.still,
    scrollZoom: false,
    cooperativeGestures: !options.still && window.matchMedia("(pointer: coarse)").matches,
    attributionControl: { compact: true },
    maxPitch: 78,
    fadeDuration: 0,
  });
  if (!options.still) map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
  map.on("load", addPlanLayers);
  map.on("error", (e) => {
    if (!everLoaded && /style|Failed to fetch/i.test(e.error?.message)) onFailure();
  });
  // Follow the site's light or dark theme while the map is open.
  const themeWatch = new MutationObserver(() => setLook(currentLook()));
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  /** Swap the basemap for the other theme, then draw the plan back over it where it was. Pins and the camera stay put. */
  function setLook(next) {
    if (next === look || destroyed) return;
    look = next;
    if (!everLoaded) { map.setStyle(LOOK[look].basemap, { diff: false }); return; }
    mapReady = false;
    map.setStyle(LOOK[look].basemap, { diff: false });
    map.once("style.load", () => {
      if (destroyed || look !== next) return;
      addStyleLayers();
      mapReady = true;
      highlight(STOPS[stop]);
    });
  }

  function move(index) {
    if (destroyed || index < 0 || index >= STOPS.length) return;
    stop = index;
    highlight(STOPS[index]);
    fly(STOPS[index]);
  }

  function featuresFor(focus) {
    if (!geo) return [];
    if (focus === "sections") return geo.features.filter((f) => f.properties.kind === "section");
    return geo.features.filter((f) => {
      const p = f.properties;
      return (p.kind === "road" && focus.indexOf(p.code) >= 0) || (p.kind === "place" && focus.indexOf(p.key) >= 0) ||
        (p.kind === "road" && focus.indexOf(p.figure) >= 0);
    });
  }

  function boundsOf(features, padMetres) {
    let b = [Infinity, Infinity, -Infinity, -Infinity];
    const add = (c) => {
      b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]);
      b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]);
    };
    const walk = (c) => (typeof c[0] === "number" ? add(c) : c.forEach(walk));
    features.forEach((f) => walk(f.geometry.coordinates));
    if (padMetres) {
      const dLat = padMetres / 110574, dLon = padMetres / (111320 * Math.cos((b[1] * Math.PI) / 180));
      b = [b[0] - dLon, b[1] - dLat, b[2] + dLon, b[3] + dLat];
    }
    return [[b[0], b[1]], [b[2], b[3]]];
  }

  /* ------------------------------------------------------------ motion */

  function stopDrift() {
    if (drift) { cancelAnimationFrame(drift); drift = null; }
  }
  /** After the camera lands, it keeps turning slowly around its subject, like a drone holding position. */
  function startDrift(speed) {
    if (reduceMotion || destroyed) return;
    stopDrift();
    let last = performance.now();
    (function spin(now) {
      map.setBearing(map.getBearing() + (now - last) * speed);
      last = now;
      drift = requestAnimationFrame(spin);
    })(last);
  }

  /** One loop for the small animations: flowing roads, the pulse and breathing station areas. */
  function startLoop() {
    if (reduceMotion || loop) return;
    let dash = 0, lastDash = 0;
    const started = performance.now();
    (function frame(now) {
      if (destroyed) return;
      if (!document.hidden && mapReady) {
        if (now - lastDash > 70) {
          dash = (dash + 1) % DASHES.length;
          lastDash = now;
          map.setPaintProperty("sp-roads-flow", "line-dasharray", DASHES[dash]);
        }
        const t = ((now - started) % 2200) / 2200;
        map.setPaintProperty("sp-pulse", "circle-radius", 8 + t * 46);
        map.setPaintProperty("sp-pulse", "circle-stroke-opacity", pulseAt ? (1 - t) * 0.9 : 0);
        const breathe = 0.5 + 0.5 * Math.sin((now - started) / 700);
        const s = STOPS[stop];
        if (s && s.figures.indexOf("H1.2") >= 0) map.setPaintProperty("sp-rings", "fill-opacity", 0.12 + breathe * 0.14);
      }
      loop = requestAnimationFrame(frame);
    })(started);
  }

  function highlight(s) {
    if (!mapReady) return;
    const codes = Array.isArray(s.focus) ? s.focus : [];
    const roadsOn = s.figures.indexOf("B1.3") >= 0 || s.figures.indexOf("B1.5") >= 0;
    const inFocus = ["in", ["get", "code"], ["literal", codes]];
    map.setPaintProperty("sp-roads", "line-opacity", roadsOn ? ["case", inFocus, 1, 0.25] : 0.7);
    map.setPaintProperty("sp-roads", "line-width", roadsOn ? ["case", inFocus, 7, 4] : 4.5);
    map.setPaintProperty("sp-roads-flow", "line-opacity", roadsOn ? ["case", inFocus, 0.95, 0] : 0);
    map.setPaintProperty("sp-rings", "fill-opacity", s.figures.indexOf("H1.2") >= 0 ? 0.2 : 0.06);
    map.setPaintProperty("sp-rings-line", "line-opacity", s.figures.indexOf("H1.2") >= 0 ? 1 : 0.4);
    map.setPaintProperty("sp-footprint", "fill-extrusion-height", s.figures.indexOf("H1.3") >= 0 ? 60 : 8);
    map.setPaintProperty("sp-footprint", "fill-extrusion-opacity", s.figures.indexOf("H1.3") >= 0 ? 0.92 : 0.5);
    map.setPaintProperty("sp-park-road", "line-width", s.figures.indexOf("E1.3") >= 0 ? 10 : 5);
    map.setPaintProperty("sp-section-fill", "fill-opacity", s.focus === "sections" ? 0.1 : 0.03);
    map.setPaintProperty("sp-section-glow", "line-opacity", s.focus === "sections" ? 0.5 : 0.12);
    // A pulse marks the subject of every stop except the overview.
    const features = s.focus === "sections" ? [] : featuresFor(s.focus);
    if (features.length) {
      const b = boundsOf(features);
      pulseAt = [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2];
    } else pulseAt = null;
    map.getSource("sp-focus").setData({
      type: "FeatureCollection",
      features: pulseAt ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: pulseAt } }] : [],
    });
  }

  function inset() {
    if (options.inset) return options.inset();
    const wide = map.getContainer().clientWidth > 760;
    return wide ? { top: 60, bottom: 90, left: 460, right: 70 } : { top: 40, bottom: 40, left: 24, right: 24 };
  }

  function fly(s, first) {
    if (!mapReady) return;
    stopDrift();
    const padding = inset();
    const bounds = boundsOf(featuresFor(s.focus), s.pad || 0);
    if (!isFinite(bounds[0][0])) return;
    // Zoom that fits the (rotated) bounds in the free area, worked out directly so it doesn't depend on the padding
    // left on the map by the previous stop. 512 px is MapLibre's world size at zoom 0.
    const mx = (lon) => (lon + 180) / 360;
    const my = (lat) => {
      const r = (lat * Math.PI) / 180;
      return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
    };
    const dx = mx(bounds[1][0]) - mx(bounds[0][0]), dy = my(bounds[0][1]) - my(bounds[1][1]);
    const a = (s.bearing * Math.PI) / 180,
      w = Math.abs(dx * Math.cos(a)) + Math.abs(dy * Math.sin(a)),
      h = Math.abs(dx * Math.sin(a)) + Math.abs(dy * Math.cos(a));
    const box = map.getContainer();
    const fit = Math.log2(Math.min(
      Math.max(80, box.clientWidth - padding.left - padding.right) / (w * 512),
      Math.max(80, box.clientHeight - padding.top - padding.bottom) / (h * 512),
    ));
    const index = STOPS.indexOf(s);
    const target = {
      center: [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2],
      padding,
      zoom: Math.min(fit + (s.zoomBoost || 0.5), 17),
      bearing: s.bearing,
      pitch: s.pitch,
    };
    if (reduceMotion) map.jumpTo(target);
    // Slow flights that ease in and out (a sine curve), so the camera glides like a drone rather than jumping.
    else map.flyTo({ ...target, duration: first ? 6000 : 4200, curve: first ? 1.5 : 1.2, essential: true,
      easing: (t) => (1 - Math.cos(Math.PI * t)) / 2 });
    map.once("moveend", () => {
      if (stop === index && !destroyed) startDrift(s.focus === "sections" ? 0.0025 : 0.0009);
    });
  }

  /* ------------------------------------------------------------- popups */

  function sectionPopup(name, lngLat) {
    const own = plan.figures.filter((f) => f.area === name);
    const shared = plan.figures.filter((f) => f.area.indexOf("Kawasan RKK") === 0);
    const box = el("div", "popup");
    box.appendChild(el("h4", null, name + ": " + own.length + (own.length === 1 ? " map" : " maps") + (shared.length ? ", plus " + shared.length + " for the whole area" : "")));
    const ul = el("ul");
    own.concat(shared).forEach((f) => {
      const li = el("li"), b = el("button"), sw = el("i");
      b.type = "button";
      sw.style.setProperty("--c", THEME_HEX[f.theme] || ACCENT);
      b.appendChild(sw);
      const t = el("span", null, f.id + " " + plan.themes[f.theme].en + (f.area === name ? "" : " (whole area)") + " ");
      t.appendChild(el("small", null, "p. " + f.pdf_page));
      b.appendChild(t);
      b.addEventListener("click", () => { popup.remove(); browse(f); });
      li.appendChild(b);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    const popup = new maplibregl.Popup({ offset: 14, maxWidth: "340px" }).setLngLat(lngLat).setDOMContent(box).addTo(map);
  }

  function addPin(lngLat, className, text, onClick, colour, anchor) {
    const pin = el("button", "sp-pin " + className);
    pin.type = "button";
    if (colour) {
      const dot = el("i");
      dot.style.setProperty("--c", colour);
      pin.appendChild(dot);
    }
    pin.appendChild(document.createTextNode(text));
    pin.addEventListener("click", (e) => { e.stopPropagation(); stopDrift(); onClick(); });
    new maplibregl.Marker({ element: pin, anchor: anchor || "bottom" }).setLngLat(lngLat).addTo(map);
  }

  /* ------------------------------------------------------------- layers */

  /** Everything drawn into the basemap's style. Runs again after a theme change, because a new style starts empty. */
  function addStyleLayers() {
    const style = map.getStyle();
    const firstLabel = (style.layers || []).filter((l) => l.type === "symbol")[0];
    const before = firstLabel ? firstLabel.id : undefined;
    const c = LOOK[look];
    // Soft light and a hazy horizon, so the tilted views read as a place rather than a flat chart.
    try {
      map.setLight({ anchor: "viewport", ...c.light, position: [1.4, 210, 35] });
      if (map.setSky) map.setSky({ ...c.sky, "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.7, "fog-ground-blend": 0.35, "atmosphere-blend": 0.5 });
    } catch { /* older engines: no sky */ }
    map.addSource("sp", { type: "geojson", data: geo });
    map.addSource("sp-focus", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    if (style.sources && style.sources.openmaptiles) {
      if (map.getLayer("building")) map.setLayoutProperty("building", "visibility", "none");
      map.addLayer({
        id: "sp-buildings", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 13,
        paint: {
          "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 8], 0, c.buildings[0], 40, c.buildings[1], 120, c.buildings[2], 250, c.buildings[3]],
          "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 13, 0, 14.6, ["coalesce", ["get", "render_height"], 8]],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": c.buildingOpacity,
          "fill-extrusion-vertical-gradient": true,
        },
      }, before);
    }
    const road = ["all", ["==", ["get", "kind"], "road"], ["==", ["get", "figure"], "B1.3"]];
    map.addLayer({ id: "sp-section-fill", type: "fill", source: "sp", filter: ["==", ["get", "kind"], "section"],
      paint: { "fill-color": c.accent, "fill-opacity": 0.05, "fill-opacity-transition": { duration: 900 } } }, before);
    map.addLayer({ id: "sp-section-glow", type: "line", source: "sp", filter: ["==", ["get", "kind"], "section"],
      paint: { "line-color": c.accent, "line-width": 12, "line-blur": 10, "line-opacity": 0.4, "line-opacity-transition": { duration: 900 } } }, before);
    map.addLayer({ id: "sp-section-line", type: "line", source: "sp", filter: ["==", ["get", "kind"], "section"],
      paint: { "line-color": c.ink, "line-width": 2, "line-dasharray": [2, 1.5], "line-opacity": 0.7 } }, before);
    map.addLayer({ id: "sp-rings", type: "fill", source: "sp", filter: ["==", ["get", "kind"], "ring"],
      paint: { "fill-color": THEME_HEX.economy, "fill-opacity": 0.08, "fill-opacity-transition": { duration: 300 } } }, before);
    map.addLayer({ id: "sp-rings-line", type: "line", source: "sp", filter: ["==", ["get", "kind"], "ring"],
      paint: { "line-color": THEME_HEX.economy, "line-width": 1.6, "line-dasharray": [3, 2], "line-opacity-transition": { duration: 700 } } }, before);
    map.addLayer({ id: "sp-roads-case", type: "line", source: "sp", filter: road, layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": c.casing, "line-width": 12, "line-opacity": 0.9 } }, before);
    map.addLayer({ id: "sp-roads", type: "line", source: "sp", filter: road, layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": c.roads, "line-width": 5, "line-opacity": 0.9, "line-width-transition": { duration: 700 }, "line-opacity-transition": { duration: 700 } } }, before);
    map.addLayer({ id: "sp-roads-flow", type: "line", source: "sp", filter: road, layout: { "line-cap": "butt", "line-join": "round" },
      paint: { "line-color": "#ffffff", "line-width": 2.4, "line-opacity": 0, "line-dasharray": DASHES[0], "line-opacity-transition": { duration: 500 } } }, before);
    map.addLayer({ id: "sp-park-road", type: "line", source: "sp", filter: ["==", ["get", "figure"], "E1.3"], layout: { "line-cap": "round" },
      paint: { "line-color": THEME_HEX.parks, "line-width": 5, "line-width-transition": { duration: 700 } } }, before);
    map.addLayer({ id: "sp-footprint", type: "fill-extrusion", source: "sp", filter: ["==", ["get", "kind"], "footprint"],
      paint: { "fill-extrusion-color": HEALTH, "fill-extrusion-height": 8, "fill-extrusion-opacity": 0.5,
        "fill-extrusion-height-transition": { duration: 1400 } } });
    map.addLayer({ id: "sp-pulse", type: "circle", source: "sp-focus",
      paint: { "circle-radius": 10, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": c.accent, "circle-stroke-width": 2.5,
        "circle-stroke-opacity": 0, "circle-pitch-alignment": "map" } });
    map.addLayer({ id: "sp-focus-dot", type: "circle", source: "sp-focus",
      paint: { "circle-radius": 6, "circle-color": c.accent, "circle-stroke-color": c.halo, "circle-stroke-width": 2.5, "circle-pitch-alignment": "map" } });
  }

  function addPlanLayers() {
    if (destroyed) return;
    everLoaded = true;
    // The theme may have changed while the first basemap loaded.
    if (look !== currentLook()) { look = currentLook(); map.setStyle(LOOK[look].basemap, { diff: false }); map.once("style.load", addPlanLayers); return; }
    addStyleLayers();
    geo.features.forEach((f) => {
      const p = f.properties;
      if (p.kind === "section") {
        const b = boundsOf([f]);
        const centre = [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2];
        addPin(centre, "section", p.name, () => sectionPopup(p.name, centre));
      } else if (p.kind === "place") {
        const target = STOPS.findIndex((s) => Array.isArray(s.focus) && s.focus.indexOf(p.key) >= 0);
        addPin(f.geometry.coordinates, "", p.name, () => selectStop(target), p.figure === "H1.3" ? HEALTH : THEME_HEX.economy);
      } else if (p.kind === "road" && p.figure === "E1.3") {
        const line = f.geometry.coordinates,
          park = STOPS.findIndex((s) => s.figures.indexOf("E1.3") >= 0);
        addPin(line[Math.floor(line.length / 2)], "", p.name + " playground", () => selectStop(park), THEME_HEX.parks, "top");
      }
    });
    function roadPopup(e, figure, page) {
      const p = e.features[0].properties, d = el("div", "popup");
      d.appendChild(el("h4", null, (p.code.indexOf("PJ") === 0 ? p.code + " " : "") + p.name));
      d.appendChild(el("p", "note", p.what + ". Figure " + figure + ", page " + page + "."));
      new maplibregl.Popup({ offset: 8, maxWidth: "280px" }).setLngLat(e.lngLat).setDOMContent(d).addTo(map);
    }
    map.on("click", "sp-roads", (e) => roadPopup(e, "B1.3", byId["B1.3"].pdf_page));
    map.on("click", "sp-park-road", (e) => roadPopup(e, "E1.3", byId["E1.3"].pdf_page));
    ["sp-roads", "sp-park-road"].forEach((id) => {
      map.on("mouseenter", id, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", id, () => { map.getCanvas().style.cursor = ""; });
    });
    ["mousedown", "touchstart", "wheel"].forEach((ev) => map.on(ev, stopDrift));
    mapReady = true;
    startLoop();
    highlight(STOPS[stop]);
    fly(STOPS[stop], options.intro !== false);
  }

  return {
    move,
    resize: () => map.resize(),
    destroy() {
      destroyed = true;
      stop = -1;
      stopDrift();
      themeWatch.disconnect();
      if (loop) cancelAnimationFrame(loop);
      map.remove();
    },
  };
}
