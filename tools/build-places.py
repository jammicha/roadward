"""Step 2 of the places data: join OpenStreetMap places with Wikipedia and write places/<lat>_<lon>.json,
one file per degree square, for the "staying somewhere" planner.

Runs in GitHub Actions (.github/workflows/build-places.yml). Input: *.jsonl.gz from tools/places-raw.py and sights-us.json.
Each file: {"see": [[name, kind, lat, lon, views, blurb, thumb, title, hours, site, phone, address, fee, visitor centres]...],
            "eat": [[name, kind, lat, lon, cuisine, hours, site, phone, address]...],
            "charge": [[name, lat, lon, kW, stalls, plugs, address]...]}
Places © OpenStreetMap contributors (ODbL); blurbs from Wikipedia (CC BY-SA 4.0); sitelinks from Wikidata (CC0).
Usage: python3 tools/build-places.py raw/ sights-us.json places/
"""
import glob, gzip, json, math, os, re, sys, time, urllib.parse, urllib.request

UA = {"User-Agent": "roadward-build-places/1.0 (https://github.com/jammicha/roadward)"}
WP, SPARQL = "https://en.wikipedia.org/w/api.php", "https://query.wikidata.org/sparql"
raw_dir, sights_file, out_dir = sys.argv[1:4]

def get(url, params, tries=8):
    data = urllib.parse.urlencode(params).encode()
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, UA), timeout=90) as r: return json.load(r)
        except Exception as e:
            err = e; wait = getattr(e, "headers", None) and e.headers.get("Retry-After")
            time.sleep(min(120, int(wait)) if wait and wait.isdigit() else 5 * (i + 1))
    raise RuntimeError(f"{url}: {err}")

def chunks(xs, n): return [xs[i:i + n] for i in range(0, len(xs), n)]
def km(a, b, c, d):
    p = math.pi / 180; h = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))
def words(s): return set(re.findall(r"[a-z0-9]+", re.sub(r"\(.*?\)|, .*", "", s.lower()))) - {"the", "of", "and", "at", "museum", "park", "state"}
def url(u):
    u = (u or "").split(";")[0].strip()
    if u and not re.match(r"https?://", u, re.I): u = "https://" + u
    return u if re.match(r"https?://[^\s\"'<>]+\.[^\s\"'<>]+$", u) and not re.search(r"yahoo\.com|facebook\.com|yelp\.com|tripadvisor", u) else ""
def address(t): return ", ".join(x for x in [" ".join(x for x in [t.get("addr:housenumber"), t.get("addr:street")] if x), t.get("addr:city")] if x)

def titles_for(ids):
    out = {}
    for b in chunks(ids, 300):
        q = "SELECT ?i ?t WHERE { VALUES ?i { %s } ?a schema:about ?i; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?t }" % " ".join("wd:" + x for x in b)
        for r in get(SPARQL, {"query": q, "format": "json"})["results"]["bindings"]: out[r["i"]["value"].rsplit("/", 1)[1]] = r["t"]["value"]
        time.sleep(0.5)
    return out

def views(titles):
    out, cont = {}, {}
    while True:
        j = get(WP, {"action": "query", "format": "json", "formatversion": 2, "prop": "pageviews", "titles": "|".join(titles), **cont})
        for p in j["query"].get("pages", []):
            if p.get("pageviews"): out[p["title"]] = max(out.get(p["title"], 0), round(sum(v or 0 for v in p["pageviews"].values()) / 2))
        if "continue" not in j: return out
        cont = j["continue"]

def details(titles):
    out, cont = {}, {}
    while True:
        j = get(WP, {"action": "query", "format": "json", "formatversion": 2, "prop": "extracts|pageimages", "titles": "|".join(titles), "exintro": 1,
                     "explaintext": 1, "exsentences": 2, "exlimit": 20, "piprop": "thumbnail", "pithumbsize": 330, "pilimit": 20, **cont})
        for p in j["query"].get("pages", []):
            o = out.setdefault(p["title"], ["", ""])
            if p.get("extract"): o[0] = p["extract"]
            if p.get("thumbnail"): o[1] = p["thumbnail"]["source"]
        if "continue" not in j: return out
        cont = j["continue"]

def blurb(s):
    s = re.sub(r"\s*\([^()]*\)", "", re.sub(r"\s+", " ", s)).strip()
    if len(s) <= 190: return s
    cut = s[:190]
    return cut[:cut.rfind(". ") + 1] if cut.rfind(". ") > 80 else cut[:cut.rfind(" ")].rstrip(",;") + "…"
def picture(u):
    u = re.sub(r"^https://(thumb|upload)\.wikimedia\.org/wikipedia/", "", u.split("?")[0])
    return "" if u.startswith("http") or re.search(r"logo|\.svg|locator|_map[_.]", u, re.I) else u

GONE = re.compile(r"^[^.]{0,120}?\b(was|were) (a|an|the|one|two|once)\b|\b(defunct|demolished|permanently closed|now closed|proposed|under construction|private residence)\b", re.S)
OLD = {"Ghost town", "Fort", "Battlefield", "Historic site", "Memorial", "Monument", "Museum ship"}
RIDE = re.compile(r"\b(roller coaster|dark ride|thrill ride|drop tower|flat ride|water slide|log flume|Ferris wheel)\b", re.I)
HUGE = {"National park", "National monument", "State park", "Nature reserve", "Canyon", "Dunes"}

see, eat, charge, doors = [], [], [], []
for f in sorted(glob.glob(raw_dir + "/*.jsonl.gz")):
    n = 0
    for line in gzip.open(f, "rt"):
        group, kind, name, lat, lon, t = json.loads(line); n += 1
        {"sight": see, "food": eat, "charge": charge, "door": doors}[group].append([kind, name, lat, lon, t])
    print(os.path.basename(f), n, flush=True)
print("read", len(see), "sights", len(eat), "places to eat", len(charge), "chargers", flush=True)

ids = sorted({t["wikidata"] for _, _, _, _, t in see if re.match(r"Q\d+$", t.get("wikidata", ""))})
title = titles_for(ids); print(len(ids), "Wikidata ids,", len(title), "with an article", flush=True)
known = {r[0]: r for r in json.load(open(sights_file))}
for x in see:
    w = x[4].get("wikipedia", "")
    x.append(title.get(x[4].get("wikidata", "")) or (w[3:].replace("_", " ") if w.startswith("en:") and "#" not in w else ""))
new = sorted({x[5] for x in see if x[5]} - set(known)); V = {}
for i, b in enumerate(chunks(new, 50)):
    V.update(views(b)); time.sleep(0.3)
    if i % 50 == 0: print("views", i * 50, "of", len(new), flush=True)

# One row per place. The OpenStreetMap listing adds hours and a website to a Wikipedia sight we already have.
best = {}
for kind, name, lat, lon, t, art in see:
    k = known.get(art); v = k[4] if k else V.get(art, 0); site, hours = url(t.get("website") or t.get("contact:website") or t.get("url")), t.get("opening_hours", "")
    if kind in ("Historic site", "Park", "Garden", "Nature reserve", "Attraction", "Beach", "Lookout") and v < 120 and not (site and hours): continue
    if k and k[1] not in ("Attraction", "Museum"): kind = k[1]
    p = [name, kind, lat, lon, v, k[5] if k else "", k[6] if k else "", art, hours[:160], site, (t.get("phone") or t.get("contact:phone") or "").split(";")[0], address(t), t.get("fee", "") if t.get("fee") in ("yes", "no") else ""]
    if kind in ('Amusement park', 'Attraction') and re.search(r'\b(water ?park|splash|wave pool|waterslides?)\b', name, re.I): p[1] = 'Water park'
    key = art or (name.lower(), round(lat, 1), round(lon, 1)); old = best.get(key)
    if not old or (bool(hours), bool(site)) > (bool(old[8]), bool(old[9])): best[key] = p
rows = list(best.values())
cell = {}
for r in rows: cell.setdefault((round(r[2], 1), round(r[3], 1)), []).append(r)
for art, k in known.items():
    if art in best: continue
    near = [r for a in (-0.1, 0, 0.1) for b in (-0.1, 0, 0.1) for r in cell.get((round(round(k[2], 1) + a, 1), round(round(k[3], 1) + b, 1)), []) if not r[7]]
    twin = next((r for r in near if km(k[2], k[3], r[2], r[3]) < (8 if k[1] in HUGE else 1.5) and words(art) and words(art) == words(r[0])), None)
    if twin: twin[1] = k[1]; twin[4:8] = [k[4], k[5], k[6], art]
    else: rows.append([re.sub(r" \([^()\d]*\)$", "", art), k[1], k[2], k[3], k[4], k[5], k[6], art, "", "", "", "", ""])

# Big parks get the doors people use: their own visitor centres, so a drive isn't planned to the middle of the wilderness.
BIG = {"National park": 70, "National monument": 30, "State park": 12}
for r in rows:
    r.append([])
    if r[1] not in BIG: continue
    w = words(r[0]) - {"national", "monument", "preserve", "recreation", "area", "great"}
    near = [(km(r[2], r[3], d[2], d[3]), d) for d in doors if abs(d[2] - r[2]) < 0.7 and km(r[2], r[3], d[2], d[3]) < BIG[r[1]]]
    own = [d for _, d in sorted(near, key=lambda x: x[0]) if (w and w <= words(d[1] + " " + d[4].get("operator", "") + " " + d[4].get("website", "").replace("-", " ").replace("/", " ")))
           or (r[1] == "National park" and re.search(r"national park service|\bnps\b|parks canada", d[4].get("operator", "") + " " + d[4].get("website", ""), re.I))]
    r[13] = [[d[2], d[3], d[1]] for d in own[:5]]
print(sum(1 for r in rows if r[13]), "parks with a visitor centre", flush=True)

def worth(r): return math.log(r[4] + 30) + (0.7 if r[9] else 0) + (0.7 if r[8] else 0) - (1.5 if r[1] in ("Ghost town", "Dam", "Bowling", "Historic site", "Mountain pass") else 0)
half = {}
for r in rows:
    if RIDE.search(r[5]) or (r[1] == "Ghost town" and r[4] < 400) or (r[1] in ("Dam", "Mountain pass") and r[4] < 600): continue
    half.setdefault((math.floor(r[2] * 4), math.floor(r[3] * 4)), []).append(r)
rows = [r for rs in half.values() for r in sorted(rs, key=worth, reverse=True)[:45]]
need = [r for r in rows if r[7] and not r[5]]; print(len(rows), "kept,", len(need), "need a blurb", flush=True)
D = {}
for i, b in enumerate(chunks(sorted({r[7] for r in need}), 20)):
    D.update(details(b)); time.sleep(0.3)
    if i % 50 == 0: print("blurbs", i * 20, flush=True)
out = {}
def put(part, lat, lon, row): out.setdefault((math.floor(lat), math.floor(lon)), {"see": [], "eat": [], "charge": []})[part].append(row)
for r in rows:
    if r[7] and not r[5]:
        ex, th = D.get(r[7], ["", ""]); r[5], r[6] = blurb(ex), picture(th)
        if RIDE.search(r[5]) or (r[1] not in OLD and GONE.search(r[5])): continue
    put("see", r[2], r[3], r)

half = {}
for kind, name, lat, lon, t, *_ in eat:
    site = url(t.get("website") or t.get("contact:website") or t.get("url"))
    if site: half.setdefault((math.floor(lat * 10), math.floor(lon * 10)), []).append([name, kind, lat, lon, t.get("cuisine", "").replace("_", " ")[:40], t["opening_hours"][:160], site, (t.get("phone") or t.get("contact:phone") or "").split(";")[0], address(t)])
names = {}
for rs in half.values():
    for r in rs: names[r[0].lower()] = names.get(r[0].lower(), 0) + 1
for rs in half.values():   # chains show up again and again; about 14 local places per 7 x 6 miles is plenty
    rs = [r for r in rs if names[r[0].lower()] < 12]
    for kinds, most in ((("restaurant", "food_court"), 12), (("cafe",), 4), (("fast_food",), 4), (("ice_cream",), 2)):
        for r in sorted([r for r in rs if r[1] in kinds], key=lambda r: (not r[4], not r[7], r[0]))[:most]: put("eat", r[2], r[3], r)
for kind, name, lat, lon, t, *_ in charge:
    kw = max([float(x) for k, v in t.items() if k.endswith(":output") for x in re.findall(r"(\d+(?:\.\d+)?)\s*kW", v)] or [0])
    plugs = sorted({"CCS" if "type1_combo" in k else "Tesla" if re.search("tesla|nacs", k) else "CHAdeMO" if "chademo" in k else "" for k in t if k.startswith("socket:")} - {""})
    put("charge", lat, lon, [name, lat, lon, round(kw), t.get("capacity", "")[:3], "/".join(plugs), address(t)])
os.makedirs(out_dir, exist_ok=True)
for (a, b), d in out.items(): json.dump(d, open(f"{out_dir}/{a}_{b}.json", "w"), separators=(",", ":"), ensure_ascii=False)
json.dump(sorted(f"{a}_{b}" for a, b in out), open(f"{out_dir}/index.json", "w"), separators=(",", ":"))
print(len(out), "files,", {k: sum(len(d[k]) for d in out.values()) for k in ("see", "eat", "charge")}, flush=True)
