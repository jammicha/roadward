"""Last step of the places data: clean up places/*.json in place. Safe to run again.
Park doors: tools/park-doors.json has the visitor centres people drive to, so nobody is sent to the middle of a big park.
Usage: python3 tools/tidy-places.py places/
"""
import glob, json, re, sys
DOORS = json.load(open(re.sub(r"[^/]*$", "", __file__) + "park-doors.json"))
SUNK = re.compile(r"\b(shipwreck|wreck|sank|sunk|ran aground|fighter|bomber|warplane|trainer aircraft|attack aircraft|main battle tank|howitzer|was an? \w+ (school|hospital|hotel))\b", re.I)
KIND = {"Gathering Place (Tulsa park)": "Park"}
n = 0
for f in glob.glob(sys.argv[1].rstrip("/") + "/*_*.json"):
    d = json.load(open(f)); out = []
    for r in d["see"]:
        name, kind, views, blurb, art = r[0].split(";")[0].strip(), r[1], r[4], r[5], r[7]
        if kind in ("Historic site", "Attraction") and SUNK.search(blurb): n += 1; continue
        if kind == "Attraction" and re.search(r"\bis an? [^.]{0,80}\b(arena|stadium|ballpark|convention cent(er|re)|shopping mall|speedway|racetrack)\b", blurb): n += 1; continue   # nothing to see without an event
        if re.search(r"\bis an? [^.]{0,40}\b(species|genus|breed|fictional|surname)\b", blurb): n += 1; continue   # tagged with what it shows
        if kind == "Historic site" and re.search(r"\b(freighter|schooner|steamship|steamer)\b", blurb): n += 1; continue
        if kind == "Historic site" and views < 250 and not r[9]: n += 1; continue      # mostly private houses
        if re.search(r"\baquarium\b", name, re.I): kind = "Aquarium"
        if re.search(r"National Historic(al)? (Park|Site)\b", name) and kind in ("Park", "Nature reserve"): kind = "Historic site"
        if re.search(r"National (Lakeshore|Seashore|Recreation Area)\b", name): kind = "National park"
        if kind == "National park" and not re.search(r"National (and State )?Park|Lakeshore|Seashore|Recreation Area", name): kind = "Historic site"
        kind = KIND.get(art, kind)
        r[0], r[1] = name, kind
        if art in DOORS: r[13] = DOORS[art]
        elif kind == "National park": r[13] = []
        out.append(r)
    d["see"] = out
    d["eat"] = [[r[0].split(";")[0].strip()] + r[1:] for r in d["eat"]]
    json.dump(d, open(f, "w"), separators=(",", ":"), ensure_ascii=False)
print(n, "removed")
