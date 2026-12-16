import maplibregl from "maplibre-gl";
import { plan, byId } from "./plan";
import { STOPS } from "./stops";
const BASEMAP = "https://tiles.openfreemap.org/styles/positron";
const THEME_HEX = {
  zoning: "#EE7FB0",
  roads: "#4F7FF0",
  wifi: "#2FB5AC",
  parks: "#5DB548",
  economy: "#F08A2E",
};
const HEALTH = "#E2553C";
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

export function mountMap(container, geo, selectStop, browse, onFailure) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stop = 0,
    orbit = null,
    mapReady = false;
  const map = new maplibregl.Map({
    container,
    style: BASEMAP,
    center: [101.633, 3.102],
    zoom: 13.2,
    pitch: 50,
    bearing: -18,
    cooperativeGestures: true,
    attributionControl: { compact: true },
    maxPitch: 75,
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-left");
  map.on("load", addPlanLayers);
  map.on("error", (e) => {
    if (!mapReady && /style|Failed to fetch/i.test(e.error?.message)) onFailure();
  });
  function move(index) {
    stop = index;
    highlight(STOPS[index]);
    fly(STOPS[index]);
  }
  function featuresFor(focus) {
    if (!geo) return [];
    if (focus === "sections")
      return geo.features.filter(function (f) {
        return f.properties.kind === "section";
      });
    return geo.features.filter(function (f) {
      const p = f.properties;
      return (
        (p.kind === "road" && focus.indexOf(p.code) >= 0) ||
        (p.kind === "place" && focus.indexOf(p.key) >= 0)
      );
    });
  }

  function boundsOf(features, padMetres) {
    let b = [Infinity, Infinity, -Infinity, -Infinity];
    function add(c) {
      b[0] = Math.min(b[0], c[0]);
      b[1] = Math.min(b[1], c[1]);
      b[2] = Math.max(b[2], c[0]);
      b[3] = Math.max(b[3], c[1]);
    }
    function walk(c) {
      if (typeof c[0] === "number") add(c);
      else c.forEach(walk);
    }
    features.forEach(function (f) {
      walk(f.geometry.coordinates);
    });
    if (padMetres) {
      const dLat = padMetres / 110574,
        dLon = padMetres / (111320 * Math.cos((b[1] * Math.PI) / 180));
      b = [b[0] - dLon, b[1] - dLat, b[2] + dLon, b[3] + dLat];
    }
    return [
      [b[0], b[1]],
      [b[2], b[3]],
    ];
  }

  function stopOrbit() {
    if (orbit) {
      cancelAnimationFrame(orbit);
      orbit = null;
    }
  }
  function startOrbit() {
    if (reduceMotion || !map) return;
    stopOrbit();
    let last = performance.now();
    (function spin(now) {
      map.setBearing(map.getBearing() + (now - last) * 0.003);
      last = now;
      orbit = requestAnimationFrame(spin);
    })(last);
  }

  function highlight(s) {
    if (!mapReady) return;
    const codes = Array.isArray(s.focus) ? s.focus : [];
    const roadsOn = s.figures.indexOf("B1.3") >= 0 || s.figures.indexOf("B1.5") >= 0;
    const inFocus = ["in", ["get", "code"], ["literal", codes]];
    map.setPaintProperty("sp-roads", "line-opacity", roadsOn ? ["case", inFocus, 1, 0.3] : 0.75);
    map.setPaintProperty("sp-roads", "line-width", roadsOn ? ["case", inFocus, 8, 4] : 4.5);
    map.setPaintProperty("sp-rings", "fill-opacity", s.figures.indexOf("H1.2") >= 0 ? 0.22 : 0.07);
    map.setPaintProperty(
      "sp-footprint",
      "fill-extrusion-opacity",
      s.figures.indexOf("H1.3") >= 0 ? 0.95 : 0.55,
    );
    map.setPaintProperty("sp-park-road", "line-width", s.figures.indexOf("E1.3") >= 0 ? 10 : 6);
    map.setPaintProperty("sp-section-fill", "fill-opacity", s.focus === "sections" ? 0.08 : 0.03);
  }

  function fly(s) {
    if (!mapReady) return;
    stopOrbit();
    // Frame the stop in the part of the map the tour card doesn't cover. The padding moves the camera's
    // centre there, so the zoom boost for the tilted view and the orbit both stay centred on the subject.
    const wide = map.getContainer().clientWidth > 760;
    const padding = wide
      ? { top: 50, bottom: 80, left: 440, right: 60 }
      : { top: 30, bottom: 30, left: 24, right: 24 };
    const bounds = boundsOf(featuresFor(s.focus), s.pad || 0);
    if (!isFinite(bounds[0][0])) return;
    // Zoom that fits the (rotated) bounds in the free area, worked out directly so it doesn't depend on
    // the padding left on the map by the previous stop. 512 px is MapLibre's world size at zoom 0.
    const mx = function (lon) {
      return (lon + 180) / 360;
    };
    const my = function (lat) {
      const r = (lat * Math.PI) / 180;
      return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
    };
    const dx = mx(bounds[1][0]) - mx(bounds[0][0]),
      dy = my(bounds[0][1]) - my(bounds[1][1]);
    const a = (s.bearing * Math.PI) / 180,
      w = Math.abs(dx * Math.cos(a)) + Math.abs(dy * Math.sin(a)),
      h = Math.abs(dx * Math.sin(a)) + Math.abs(dy * Math.cos(a));
    const box = map.getContainer();
    const fit = Math.log2(
      Math.min(
        (box.clientWidth - padding.left - padding.right) / (w * 512),
        (box.clientHeight - padding.top - padding.bottom) / (h * 512),
      ),
    );
    const index = STOPS.indexOf(s);
    map.flyTo({
      center: [(bounds[0][0] + bounds[1][0]) / 2, (bounds[0][1] + bounds[1][1]) / 2],
      padding: padding,
      zoom: Math.min(fit + (s.zoomBoost || 0.5), 17),
      bearing: s.bearing,
      pitch: s.pitch,
      duration: 2800,
      curve: 1.3,
    });
    if (s.focus === "sections")
      map.once("moveend", function () {
        if (stop === index) startOrbit();
      });
  }

  function sectionPopup(name, lngLat) {
    const own = plan.figures.filter(function (f) {
      return f.area === name;
    });
    const shared = plan.figures.filter(function (f) {
      return f.area.indexOf("Kawasan RKK") === 0;
    });
    const box = el("div", "popup");
    box.appendChild(
      el(
        "h4",
        null,
        name +
          ": " +
          own.length +
          (own.length === 1 ? " map" : " maps") +
          (shared.length ? ", plus " + shared.length + " for the whole area" : ""),
      ),
    );
    const ul = el("ul");
    own.concat(shared).forEach(function (f) {
      const li = el("li"),
        b = el("button"),
        sw = el("i");
      b.type = "button";
      sw.style.setProperty("--c", "var(--t-" + f.theme + ")");
      b.appendChild(sw);
      const t = el(
        "span",
        null,
        f.id + " " + plan.themes[f.theme].en + (f.area === name ? "" : " (whole area)") + " ",
      );
      t.appendChild(el("small", null, "p. " + f.pdf_page));
      b.appendChild(t);
      b.addEventListener("click", function () {
        popup.remove();
        browse(f);
      });
      li.appendChild(b);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    const popup = new maplibregl.Popup({ offset: 14, maxWidth: "340px" })
      .setLngLat(lngLat)
      .setDOMContent(box)
      .addTo(map);
  }

  function addPin(lngLat, className, text, onClick, colour, anchor) {
    const pin = el("button", "pin " + className);
    pin.type = "button";
    if (colour) {
      const dot = el("i");
      dot.style.setProperty("--c", colour);
      pin.appendChild(dot);
    }
    pin.appendChild(document.createTextNode(text));
    pin.addEventListener("click", function (e) {
      e.stopPropagation();
      stopOrbit();
      onClick();
    });
    new maplibregl.Marker({ element: pin, anchor: anchor || "bottom" })
      .setLngLat(lngLat)
      .addTo(map);
  }

  function addPlanLayers() {
    const style = map.getStyle();
    const firstLabel = (style.layers || []).filter(function (l) {
      return l.type === "symbol";
    })[0];
    const before = firstLabel ? firstLabel.id : undefined;
    map.addSource("sp", { type: "geojson", data: geo });
    if (style.sources && style.sources.openmaptiles) {
      if (map.getLayer("building")) map.setLayoutProperty("building", "visibility", "none");
      map.addLayer(
        {
          id: "sp-buildings",
          type: "fill-extrusion",
          source: "openmaptiles",
          "source-layer": "building",
          minzoom: 13,
          paint: {
            "fill-extrusion-color": [
              "interpolate",
              ["linear"],
              ["coalesce", ["get", "render_height"], 8],
              0,
              "#eef0ec",
              60,
              "#d9dee6",
              200,
              "#c3ccda",
            ],
            "fill-extrusion-height": [
              "interpolate",
              ["linear"],
              ["zoom"],
              13,
              0,
              14.4,
              ["coalesce", ["get", "render_height"], 8],
            ],
            "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
            "fill-extrusion-opacity": 0.88,
          },
        },
        before,
      );
    }
    const road = ["all", ["==", ["get", "kind"], "road"], ["==", ["get", "figure"], "B1.3"]];
    map.addLayer(
      {
        id: "sp-section-fill",
        type: "fill",
        source: "sp",
        filter: ["==", ["get", "kind"], "section"],
        paint: {
          "fill-color": "#15213A",
          "fill-opacity": 0.05,
          "fill-opacity-transition": { duration: 800 },
        },
      },
      before,
    );
    map.addLayer(
      {
        id: "sp-section-line",
        type: "line",
        source: "sp",
        filter: ["==", ["get", "kind"], "section"],
        paint: {
          "line-color": "#15213A",
          "line-width": 2.2,
          "line-dasharray": [2, 1.5],
          "line-opacity": 0.75,
        },
      },
      before,
    );
    map.addLayer(
      {
        id: "sp-rings",
        type: "fill",
        source: "sp",
        filter: ["==", ["get", "kind"], "ring"],
        paint: {
          "fill-color": THEME_HEX.economy,
          "fill-opacity": 0.1,
          "fill-opacity-transition": { duration: 900 },
        },
      },
      before,
    );
    map.addLayer(
      {
        id: "sp-rings-line",
        type: "line",
        source: "sp",
        filter: ["==", ["get", "kind"], "ring"],
        paint: { "line-color": THEME_HEX.economy, "line-width": 1.6, "line-dasharray": [3, 2] },
      },
      before,
    );
    map.addLayer(
      {
        id: "sp-roads-case",
        type: "line",
        source: "sp",
        filter: road,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": 11, "line-opacity": 0.85 },
      },
      before,
    );
    map.addLayer(
      {
        id: "sp-roads",
        type: "line",
        source: "sp",
        filter: road,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": THEME_HEX.roads,
          "line-width": 5,
          "line-opacity": 0.9,
          "line-width-transition": { duration: 700 },
          "line-opacity-transition": { duration: 700 },
        },
      },
      before,
    );
    map.addLayer(
      {
        id: "sp-park-road",
        type: "line",
        source: "sp",
        filter: ["==", ["get", "figure"], "E1.3"],
        layout: { "line-cap": "round" },
        paint: {
          "line-color": THEME_HEX.parks,
          "line-width": 6,
          "line-width-transition": { duration: 700 },
        },
      },
      before,
    );
    map.addLayer({
      id: "sp-footprint",
      type: "fill-extrusion",
      source: "sp",
      filter: ["==", ["get", "kind"], "footprint"],
      paint: {
        "fill-extrusion-color": HEALTH,
        "fill-extrusion-height": 48,
        "fill-extrusion-opacity": 0.55,
      },
    });

    geo.features.forEach(function (f) {
      const p = f.properties;
      if (p.kind === "section") {
        const b = boundsOf([f]);
        const centre = [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2];
        addPin(centre, "section", p.name, function () {
          sectionPopup(p.name, centre);
        });
      } else if (p.kind === "place") {
        const target = STOPS.findIndex(function (s) {
          return Array.isArray(s.focus) && s.focus.indexOf(p.key) >= 0;
        });
        addPin(
          f.geometry.coordinates,
          "",
          p.name,
          function () {
            selectStop(target);
          },
          p.figure === "H1.3" ? HEALTH : THEME_HEX.economy,
        );
      } else if (p.kind === "road" && p.figure === "E1.3") {
        const line = f.geometry.coordinates,
          park = STOPS.findIndex(function (s) {
            return s.figures.indexOf("E1.3") >= 0;
          });
        addPin(
          line[Math.floor(line.length / 2)],
          "",
          p.name + " playground",
          function () {
            selectStop(park);
          },
          THEME_HEX.parks,
          "top",
        );
      }
    });
    function roadPopup(e, figure, page) {
      const p = e.features[0].properties,
        d = el("div", "popup");
      d.appendChild(el("h4", null, (p.code.indexOf("PJ") === 0 ? p.code + " " : "") + p.name));
      d.appendChild(el("p", "note", p.what + ". Figure " + figure + ", page " + page + "."));
      new maplibregl.Popup({ offset: 8, maxWidth: "280px" })
        .setLngLat(e.lngLat)
        .setDOMContent(d)
        .addTo(map);
    }
    map.on("click", "sp-roads", function (e) {
      roadPopup(e, "B1.3", byId["B1.3"].pdf_page);
    });
    map.on("click", "sp-park-road", function (e) {
      roadPopup(e, "E1.3", byId["E1.3"].pdf_page);
    });
    ["sp-roads", "sp-park-road"].forEach(function (id) {
      map.on("mouseenter", id, function () {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", id, function () {
        map.getCanvas().style.cursor = "";
      });
    });
    ["mousedown", "touchstart", "wheel"].forEach(function (ev) {
      map.on(ev, stopOrbit);
    });
    mapReady = true;
    move(stop);
  }

  return {
    move,
    destroy() {
      stop = -1;
      stopOrbit();
      map.remove();
    },
  };
}
