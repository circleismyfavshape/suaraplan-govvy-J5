"""Build frontend/geo.json: real locations for the places the plan itself names, for the 3D map.

Only places named in the plan's own text are placed: the three section boundaries, the roads listed in
Figure B1.3 (PJ13-PJ18) and Figure E1.3, the two stations on Figure H1.2 and Beacon Hospital on
Figure H1.3. Geometry comes from OpenStreetMap (ODbL) through Nominatim. A result is kept only if its
address names the section the plan puts it in. Nothing is placed by guesswork: proposed new routes
(B1.5) do not exist yet, so they are not drawn.

Run (needs internet; one request per place, as Nominatim's usage policy asks):
    python scripts/build_geo.py
"""
import json
import math
import os
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "suaraplan-hackathon-build/1.0"}

SECTIONS = [("Seksyen 19", "Seksyen 19 Petaling Jaya"), ("Seksyen 51", "Seksyen 51 Petaling Jaya"),
            ("Seksyen 51A", "Seksyen 51A Petaling Jaya")]
# code, road, what the plan says (Figure B1.3 table, as recorded in proposals.json), section that must appear in the address
ROADS = [
    ("PJ13", "Jalan 51A/223", "Road and junction improvement (20 m reserve)", "Seksyen 51A", "B1.3"),
    ("PJ14", "Jalan 51A/229", "Road and junction improvement", "Seksyen 51A", "B1.3"),
    ("PJ15", "Jalan 51A/224", "One-way to two-way, 1 lane to 4 lanes", "Seksyen 51A", "B1.3"),
    ("PJ16", "Jalan 51A/225", "Road and junction improvement (20 m reserve)", "Seksyen 51A", "B1.3"),
    ("PJ18", "Jalan 51A/219", "Road improvement; southern part becomes one-way", "Seksyen 51A", "B1.3"),
    ("E1.3", "Jalan 19/9", "Playground improvement on this street", "Seksyen 19", "E1.3"),
]
POINTS = [
    ("asia-jaya", "Asia Jaya station Petaling Jaya", "KJ21 Asia Jaya", "railway", "LRT Asia Jaya", "H1.2"),
    ("dato-harun", "Kampung Dato Harun station", "KD06 Kampung Dato Harun", "railway", "KTM Kampung Dato Harun", "H1.2"),
    ("beacon", "Beacon Hospital Petaling Jaya", "Beacon Hospital", "amenity", "Beacon Hospital", "H1.3"),
]
# Figure H1.2's legend: TOD area 0-400 m and TAD area 400-800 m around each station.
RINGS_M = [("TOD (0-400 m)", 400), ("TAD (400-800 m)", 800)]


def search(query, limit=5):
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
        {"q": query, "format": "jsonv2", "limit": limit, "polygon_geojson": 1, "countrycodes": "my"})
    time.sleep(1.2)
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30))


def circle(lon, lat, radius_m, steps=72):
    ring = []
    for i in range(steps + 1):
        a = 2 * math.pi * i / steps
        dx, dy = radius_m * math.cos(a), radius_m * math.sin(a)
        ring.append([round(lon + dx / (111320 * math.cos(math.radians(lat))), 6), round(lat + dy / 110574, 6)])
    return ring


def main():
    features = []
    for name, query in SECTIONS:
        hit = next((r for r in search(query) if r["category"] == "boundary" and r["display_name"].startswith(name + ",")), None)
        if not hit or hit["geojson"]["type"] not in ("Polygon", "MultiPolygon"):
            raise SystemExit("No boundary found for " + name)
        features.append({"type": "Feature", "geometry": hit["geojson"],
                         "properties": {"kind": "section", "name": name, "osm": "%s/%s" % (hit["osm_type"], hit["osm_id"])}})
        print("section", name, hit["osm_type"], hit["osm_id"])
    for code, road, what, section, fig in ROADS:
        hits = [r for r in search(road + " Petaling Jaya") if r["category"] == "highway" and r["display_name"].startswith(road + ",")
                and (", %s," % section) in r["display_name"] and r["geojson"]["type"] == "LineString"]
        if not hits:
            raise SystemExit("No road found for %s in %s" % (road, section))
        for r in hits:
            features.append({"type": "Feature", "geometry": r["geojson"],
                             "properties": {"kind": "road", "code": code, "name": road, "what": what, "figure": fig}})
        print("road", code, road, len(hits), "segments")
    for key, query, must_start, category, label, fig in POINTS:
        hit = next((r for r in search(query) if r["category"] == category and must_start in r["display_name"]), None)
        if not hit:
            raise SystemExit("Not found: " + label)
        lon, lat = float(hit["lon"]), float(hit["lat"])
        features.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                         "properties": {"kind": "place", "key": key, "name": label, "figure": fig}})
        if hit["geojson"]["type"] in ("Polygon", "MultiPolygon") and fig == "H1.3":
            features.append({"type": "Feature", "geometry": hit["geojson"],
                             "properties": {"kind": "footprint", "name": label, "figure": fig}})
        if fig == "H1.2":
            for ring_name, radius in reversed(RINGS_M):
                features.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [circle(lon, lat, radius)]},
                                 "properties": {"kind": "ring", "name": ring_name, "radius": radius, "station": label, "figure": fig}})
        print("place", label, lat, lon)
    out = {"type": "FeatureCollection", "attribution": "Locations: © OpenStreetMap contributors (ODbL), via Nominatim",
           "features": features}
    with open(os.path.join(ROOT, "frontend", "geo.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("Wrote %d features." % len(features))


if __name__ == "__main__":
    main()
