"""Add a lodging count to towns-us.json, so the planner never sends anyone to a town with nowhere to sleep.

Counts named hotels, motels, guest houses and hostels in OpenStreetMap within 6 km of each town (capped at 9)
and writes the count as the 6th column. Runs in GitHub Actions; needs overpass-api.de.
Usage: python3 tools/add-lodging.py towns-us.json
"""
import json, math, sys, time, urllib.parse, urllib.request

path, KM = sys.argv[1], 6
towns = json.load(open(path))
points = []
for st in sorted({t[1] for t in towns}):
    country = "CA" if st in "AB BC MB NB NL NS NT NU ON PE QC SK YT".split() else "US"
    q = f'''[out:csv(::lat,::lon;false)][timeout:180];area["ISO3166-2"="{country}-{st}"]->.a;
            nwr[tourism~"^(hotel|motel|guest_house|hostel)$"][name](area.a);out center;'''
    rows = None
    for attempt in range(6):
        try:
            req = urllib.request.Request("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": q}).encode(),
                                         {"User-Agent": "roadward-add-lodging/1.0 (https://github.com/jammicha/roadward)"})
            text = urllib.request.urlopen(req, timeout=240).read().decode()
            rows = [tuple(map(float, l.split("\t"))) for l in text.splitlines() if l.count("\t") == 1 and l[0] in "-0123456789"]
            if rows or attempt >= 2: break
        except Exception as e:
            print("  retry", st, e, flush=True)
        time.sleep(20 * (attempt + 1))
    if rows is None: sys.exit(f"no answer for {st}; towns-us.json left unchanged")
    print(st, len(rows), flush=True)
    points += rows
    time.sleep(3)
if len(points) < 30000: sys.exit(f"only {len(points)} places found, which looks wrong; towns-us.json left unchanged")

grid = {}
for lat, lon in points: grid.setdefault((int(lat * 10 // 1), int(lon * 10 // 1)), []).append((lat, lon))

def near(lat, lon):
    n, c = 0, math.cos(math.radians(lat))
    dx = math.ceil(KM / (11.1 * max(c, 0.2)))
    for r in range(int(lat * 10 // 1) - 1, int(lat * 10 // 1) + 2):
        for k in range(int(lon * 10 // 1) - dx, int(lon * 10 // 1) + dx + 1):
            for a, o in grid.get((r, k), []):
                n += math.hypot(a - lat, (o - lon) * c) * 111 <= KM
    return min(n, 9)

out = [t[:5] + [near(t[2], t[3])] for t in towns]
json.dump(out, open(path, "w"), separators=(",", ":"), ensure_ascii=False)
print(len(points), "places;", sum(t[5] == 0 for t in out), "of", len(out), "towns have none")
