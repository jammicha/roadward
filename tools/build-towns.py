"""Build towns-us.json (US and Canada) for the planner.

Inputs (download first):
  cities.json  - GeoNames cities1000 as JSON, https://github.com/lutangar/cities.json (CC BY 4.0, geonames.org)
  pp.geojson   - Natural Earth 10m populated places (simple), https://github.com/nvkelso/natural-earth-vector (public domain)
Output: towns-us.json = [[name, state, lat, lon, big], ...], big=1 when Natural Earth also lists it
(a larger, well-known town, more likely to have lodging).
Usage: python3 tools/build-towns.py cities.json pp.geojson towns-us.json
"""
import json, math, sys

cities_path, ne_path, out_path = sys.argv[1:4]
CA = {"01": "AB", "02": "BC", "03": "MB", "04": "NB", "05": "NL", "07": "NS", "08": "ON",
      "09": "PE", "10": "QC", "11": "SK", "12": "YT", "13": "NT", "14": "NU"}
cities = []
for c in json.load(open(cities_path)):
    if c["country"] == "US" and len(c.get("admin1", "")) == 2:
        cities.append(c)
    elif c["country"] == "CA" and c.get("admin1") in CA:
        cities.append(dict(c, admin1=CA[c["admin1"]]))
ne = [f["properties"] for f in json.load(open(ne_path))["features"]
      if f["properties"].get("adm0name") in ("United States of America", "Canada")]

def km(a1, o1, a2, o2):
    p = math.pi / 180
    return 12742 * math.asin(math.sqrt(math.sin((a2 - a1) * p / 2) ** 2 +
           math.cos(a1 * p) * math.cos(a2 * p) * math.sin((o2 - o1) * p / 2) ** 2))

ne_by_name = {}
for p in ne:
    ne_by_name.setdefault(p["name"], []).append((p["latitude"], p["longitude"]))

rows = []
for c in cities:
    lat, lon = float(c["lat"]), float(c["lng"])
    big = any(km(lat, lon, a, o) < 15 for a, o in ne_by_name.get(c["name"], []))
    rows.append([c["name"], c["admin1"], round(lat, 4), round(lon, 4), 1 if big else 0])
rows.sort(key=lambda r: (r[1], r[0]))
json.dump(rows, open(out_path, "w"), separators=(",", ":"), ensure_ascii=False)
print(len(rows), "towns,", sum(r[4] for r in rows), "marked big")
