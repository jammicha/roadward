"""Step 1 of the places data: read an OpenStreetMap extract (GeoJSON lines from osmium export) and keep
named places a visitor might go to, one JSON list per line: [group, kind, name, lat, lon, tags].
Usage: osmium export -f geojsonseq ... | python3 tools/places-raw.py > places-raw.jsonl
Data: © OpenStreetMap contributors, ODbL.
"""
import json, re, sys

KEEP = ("wikidata", "wikipedia", "website", "contact:website", "url", "opening_hours", "phone", "contact:phone", "fee", "cuisine", "brand",
        "addr:housenumber", "addr:street", "addr:city", "addr:state", "operator", "network", "capacity", "description", "access", "ele", "indoor", "minage")
SIGHT = {("tourism", "museum"): "Museum", ("tourism", "zoo"): "Zoo", ("tourism", "aquarium"): "Aquarium", ("tourism", "theme_park"): "Amusement park",
         ("tourism", "gallery"): "Gallery", ("tourism", "viewpoint"): "Lookout", ("tourism", "attraction"): "Attraction",
         ("leisure", "water_park"): "Water park", ("leisure", "miniature_golf"): "Mini golf", ("leisure", "nature_reserve"): "Nature reserve",
         ("leisure", "garden"): "Garden", ("leisure", "park"): "Park", ("leisure", "bowling_alley"): "Bowling", ("leisure", "escape_game"): "Escape room",
         ("leisure", "trampoline_park"): "Trampoline park", ("leisure", "ice_rink"): "Ice rink", ("leisure", "amusement_arcade"): "Arcade",
         ("waterway", "waterfall"): "Waterfall", ("natural", "beach"): "Beach", ("natural", "hot_spring"): "Hot spring", ("natural", "arch"): "Natural arch",
         ("natural", "cave_entrance"): "Cave", ("boundary", "national_park"): "National park", ("boundary", "protected_area"): "Nature reserve",
         ("amenity", "planetarium"): "Planetarium", ("amenity", "marketplace"): "Market"}
FOOD = {"restaurant", "fast_food", "cafe", "ice_cream", "food_court"}
# Common kinds need a sign that someone looks after the listing or that the place is known.
PICKY = {"Park", "Nature reserve", "Garden", "Beach", "Lookout", "Gallery", "Attraction", "Market", "Cave", "Hot spring", "National park"}

def centre(g):
    xs, ys, stack = [], [], [g["coordinates"]]
    while stack:
        c = stack.pop()
        if isinstance(c[0], (int, float)): xs.append(c[0]); ys.append(c[1])
        else: stack.extend(c)
    return round((min(ys) + max(ys)) / 2, 4), round((min(xs) + max(xs)) / 2, 4)

def sort_of(t):
    if t.get("amenity") in FOOD: return "food", t["amenity"]
    if t.get("amenity") == "charging_station": return "charge", "charger"
    for (k, v), kind in SIGHT.items():
        if t.get(k) == v: return "sight", kind
    if t.get("historic") and t.get("wikidata"): return "sight", "Historic site"
    return None, None

seen = set()
for line in sys.stdin:
    line = line.strip("\x1e \n")
    if not line: continue
    f = json.loads(line); t = f["properties"]
    group, kind = sort_of(t)
    name = (t.get("name") or (t.get("network") or t.get("operator") if group == "charge" else "") or "").strip()
    if not group or not name or t.get("access") in ("private", "no") or t.get("disused") == "yes" or t.get("abandoned") == "yes": continue
    site = t.get("website") or t.get("contact:website") or t.get("url")
    if group == "food" and not (site and t.get("opening_hours") and not t.get("brand")): continue
    if group == "sight" and kind in PICKY and not (t.get("wikidata") or t.get("wikipedia") or (site and t.get("opening_hours"))): continue
    if group == "sight" and not (t.get("wikidata") or t.get("wikipedia") or site or kind == "Waterfall"): continue
    tags = {k: t[k] for k in KEEP if t.get(k)}
    if group == "charge":
        tags.update({k: v for k, v in t.items() if k.startswith("socket:") and k.endswith(":output")})
        if "upercharger" not in json.dumps(t) and not re.search(r"\b([5-9]\d|[1-4]\d\d)(\.\d)?\s*kW", json.dumps(tags)): continue
    lat, lon = centre(f["geometry"])
    key = (name.lower(), round(lat, 2), round(lon, 2), group)
    if key in seen: continue
    seen.add(key)
    print(json.dumps([group, kind, name, lat, lon, tags], ensure_ascii=False, separators=(",", ":")))
