"""Build sights-us.json (US and Canada) for the planner: places worth a stop, from Wikidata and Wikipedia.

Runs in GitHub Actions (.github/workflows/build-sights.yml), needs network, no packages.
Output rows: [title, kind, lat, lon, monthly views, blurb, thumbnail]
  title      English Wikipedia article title (the link is https://en.wikipedia.org/wiki/<title>)
  views      average monthly page views over the last 60 days, used only to rank sights
  thumbnail  path under https://thumb.wikimedia.org/wikipedia/ (or upload.wikimedia.org when it has no /thumb/), or ""
Licence: Wikidata is CC0; blurbs are from Wikipedia, CC BY-SA 4.0; images are linked, not copied.
Usage: python3 tools/build-sights.py sights-us.json build-sights.log [--extra]
"""
import json, re, sys, time, urllib.parse, urllib.request

UA = {"User-Agent": "roadward-build-sights/1.0 (https://github.com/jammicha/roadward)"}
SPARQL, WD, WP = "https://query.wikidata.org/sparql", "https://www.wikidata.org/w/api.php", "https://en.wikipedia.org/w/api.php"
COUNTRIES = {"US": "Q30", "CA": "Q16"}
# Wikidata class label -> the kind shown to travellers. Labels are resolved to ids at run time,
# so a wrong id can never slip in. Earlier entries win when a place has several classes.
KINDS = [
    ("roadside attraction", "Roadside oddity"), ("novelty architecture", "Roadside oddity"),
    ("national park of the United States", "National park"), ("national park of Canada", "National park"),
    ("national monument of the United States", "National monument"),
    ("National Historic Site of the United States", "Historic site"),
    ("National Memorial of the United States", "Memorial"),
    ("ghost town", "Ghost town"), ("battlefield", "Battlefield"), ("fort", "Fort"),
    ("waterfall", "Waterfall"), ("natural arch", "Natural arch"), ("show cave", "Cave"), ("cave", "Cave"),
    ("canyon", "Canyon"), ("gorge", "Canyon"), ("hot spring", "Hot spring"), ("impact crater", "Crater"), ("dune", "Dunes"),
    ("rock formation", "Rock formation"), ("mountain pass", "Mountain pass"),
    ("lighthouse", "Lighthouse"), ("covered bridge", "Covered bridge"), ("observation tower", "Lookout"),
    ("amusement park", "Amusement park"), ("water park", "Water park"), ("zoo", "Zoo"),
    ("public aquarium", "Aquarium"), ("botanical garden", "Garden"),
    ("heritage railway", "Heritage railway"), ("railway museum", "Train museum"),
    ("aviation museum", "Aviation museum"), ("automobile museum", "Car museum"),
    ("museum ship", "Museum ship"), ("science museum", "Science museum"), ("museum", "Museum"),
    ("state park", "State park"), ("colossal statue", "Giant statue"), ("monument", "Monument"),
    ("planetarium", "Planetarium"), ("dam", "Dam"), ("tourist attraction", "Attraction"),
]
LOG = []

def log(*a):
    LOG.append(" ".join(str(x) for x in a)); print(LOG[-1], flush=True)

def get(url, params, tries=8):
    data = urllib.parse.urlencode(params).encode()
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data, UA), timeout=90) as r:
                return json.load(r)
        except Exception as e:
            err = e
            wait = getattr(e, "headers", None) and e.headers.get("Retry-After")
            time.sleep(min(120, int(wait)) if wait and wait.isdigit() else 5 * (i + 1))
    raise RuntimeError(f"{url}: {err}")

def resolve(label):
    res = get(WD, {"action": "wbsearchentities", "search": label, "language": "en", "type": "item", "limit": 10, "format": "json"})["search"]
    hits = [r["id"] for r in res if r.get("label", "").lower() == label.lower() or r.get("match", {}).get("text", "").lower() == label.lower()]
    return hits[:4]

def places(qid, country):
    q = """SELECT ?t (SAMPLE(?c) AS ?coord) WHERE { ?i wdt:P31%s wd:%s; wdt:P17 wd:%s; wdt:P625 ?c .
      ?a schema:about ?i; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?t .
      FILTER NOT EXISTS { ?i wdt:P576 ?gone } } GROUP BY ?t"""
    for path in ("/wdt:P279*", ""):
        try:
            rows = get(SPARQL, {"query": q % (path, qid, country), "format": "json"}, 2)["results"]["bindings"]
            return path, [(r["t"]["value"], r["coord"]["value"]) for r in rows]
        except RuntimeError as e:
            log("  retry without subclasses:", qid, country, str(e)[:80])
    return None, []


def views(titles):
    out, cont = {t: 0 for t in titles}, {}
    while True:
        j = get(WP, {"action": "query", "format": "json", "formatversion": 2, "prop": "pageviews", "titles": "|".join(titles), **cont})
        for p in j["query"].get("pages", []):
            if p.get("pageviews"):
                out[p["title"]] = max(out.get(p["title"], 0), round(sum(v or 0 for v in p["pageviews"].values()) / 2))
        if "continue" not in j: return out
        cont = j["continue"]

def details(titles):
    out, cont = {}, {}
    while True:
        j = get(WP, {"action": "query", "format": "json", "formatversion": 2, "prop": "extracts|pageimages", "titles": "|".join(titles),
                     "exintro": 1, "explaintext": 1, "exsentences": 2, "exlimit": 20, "piprop": "thumbnail", "pithumbsize": 330, "pilimit": 20, **cont})
        for p in j["query"].get("pages", []):
            o = out.setdefault(p["title"], ["", ""])
            if p.get("extract"): o[0] = p["extract"]
            if p.get("thumbnail"): o[1] = p["thumbnail"]["source"]
        if "continue" not in j: return out
        cont = j["continue"]

def chunks(xs, n): return [xs[i:i + n] for i in range(0, len(xs), n)]

def run(fn, batches):
    out = {}
    for i, b in enumerate(batches):   # one at a time, as Wikipedia asks of scripts
        out.update(fn(b))
        time.sleep(0.5)
        if i % 100 == 0: log(fn.__name__, i, "of", len(batches))
    return out

def blurb(s):
    s = re.sub(r"\s*\([^()]*\)", "", re.sub(r"\s+", " ", s)).strip()
    if len(s) <= 190: return s
    cut = s[:190]
    return cut[:cut.rfind(". ") + 1] if cut.rfind(". ") > 80 else cut[:cut.rfind(" ")].rstrip(",;") + "…"

# Places whose article says they are gone or not built yet. Ghost towns, forts and battlefields are history anyway.
STILL_WORTH_IT = {"Ghost town", "Fort", "Battlefield", "Historic site", "Memorial", "Monument", "Museum ship"}
GONE = re.compile(r"^[^.]{0,120}?\b(was|were) (a|an|the|one|two|once)\b|\b(defunct|demolished|permanently closed|now closed|proposed|under construction|private residence)\b", re.S)

def picture(u):
    u = re.sub(r"^https://(thumb|upload)\.wikimedia\.org/wikipedia/", "", u.split("?")[0])
    return "" if u.startswith("http") or re.search(r"logo|\.svg|locator|_map[_.]", u, re.I) else u

def coordinates(titles):
    j = get(WP, {"action": "query", "format": "json", "formatversion": 2, "prop": "coordinates", "titles": "|".join(titles), "colimit": 50, "redirects": 1})["query"]
    names = {r["to"]: r["from"] for r in j.get("redirects", [])}
    return {p["title"]: [names.get(p["title"], p["title"]), round(p["coordinates"][0]["lat"], 4), round(p["coordinates"][0]["lon"], 4)]
            for p in j["pages"] if p.get("coordinates")}

# Well-known places whose Wikidata class is too unusual to query for (tools/extra-sights.json, title -> kind).
wanted = json.load(open(__file__.replace("build-sights.py", "extra-sights.json")))
extra = {t: [wanted[asked], lat, lon] for t, (asked, lat, lon) in run(coordinates, chunks(sorted(wanted), 50)).items()}
log(len(extra), "of", len(wanted), "hand-listed places found")
EXTRA_ONLY = "--extra" in sys.argv   # add the hand-listed places to an existing file, which takes a minute instead of an hour

found = {}
if not EXTRA_ONLY:
    for label, kind in KINDS:
        # Several items can share a label ("fort", "canyon"); use the one that has the most US places.
        qid, us = None, (None, [])
        for hit in resolve(label):
            got = places(hit, COUNTRIES["US"])
            if qid is None or len(got[1]) > len(us[1]): qid, us = hit, got
        if not qid:
            log("UNRESOLVED", label); continue
        for cc, cq in COUNTRIES.items():
            path, rows = us if cc == "US" else places(qid, cq)
            new = 0
            for t, c in rows:
                m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", c)
                if m and t not in found:
                    found[t] = [kind, round(float(m[2]), 4), round(float(m[1]), 4)]; new += 1
            log(f"{label} {qid} {cc}{'' if path else ' (direct only)'}: {len(rows)} places, {new} new")
found.update(extra)
log(len(found), "places before ranking")

V = run(views, chunks(sorted(found), 50))
# Keep the best 14 per half-degree cell (about 35 x 25 miles), so empty country keeps its few sights.
cells = {}
for t, (kind, lat, lon) in found.items():
    if V.get(t, 0) >= 60: cells.setdefault((int(lat * 2 // 1), int(lon * 2 // 1)), []).append(t)
keep = sorted(set(extra) | set(t for ts in cells.values() for t in sorted(ts, key=lambda t: -V[t])[:14]))
log(len(keep), "kept after ranking")
Dt = run(details, chunks(keep, 20))

rows = []
for t in keep:
    ex, th = Dt.get(t, ["", ""])
    kind, lat, lon = found[t]
    if kind == "Rock formation" and (re.search(r"([Ff]ormation|Group|Shale|Sandstone|Limestone|Member|Supergroup|Tuff|Chalk|Gneiss|Suite|Basin|arc|belt)( \(.*\))?$", t)
            or re.search(r"geologic(al)? unit|stratigraph", ex)): continue  # geology, not a place to visit
    if t not in extra and kind not in STILL_WORTH_IT and GONE.search(blurb(ex)): continue
    rows.append([t, kind, lat, lon, V[t], blurb(ex), picture(th)])
if EXTRA_ONLY:
    rows = sorted([r for r in json.load(open(sys.argv[1])) if r[0] not in extra] + rows)
json.dump(rows, open(sys.argv[1], "w"), separators=(",", ":"), ensure_ascii=False)
log(sum(1 for r in rows if r[5]), "with a blurb,", sum(1 for r in rows if r[6]), "with a picture")
open(sys.argv[2], "w").write("\n".join(LOG) + "\n")
