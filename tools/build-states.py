"""Build states-us.json (US states and Canadian provinces, simplified outlines) for the "You pass through" line.

Input: ne_10m_admin_1_states_provinces_lakes.geojson from https://github.com/nvkelso/natural-earth-vector (public domain)
Output: {"CO": [[lon, lat, lon, lat, ...], ...rings], ...}, simplified to about 300 m (2 km in the far north).
Usage: python3 tools/build-states.py ne_10m_admin_1_states_provinces_lakes.geojson states-us.json
"""
import json, sys

FINE, COARSE = 0.003, 0.02  # degrees; coarse for the long, broken northern coasts
NORTH = "AK BC NT NU YT NL QC ON MB".split()

def simplify(pts, tol):
    keep, stack = {0, len(pts) - 1}, [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = pts[a][:2], pts[b][:2]
        dx, dy = x2 - x1, y2 - y1
        n, far, at = dx * dx + dy * dy, 0, None
        for i in range(a + 1, b):
            x, y = pts[i][0] - x1, pts[i][1] - y1
            t = max(0, min(1, (x * dx + y * dy) / n)) if n else 0
            d = (x - t * dx) ** 2 + (y - t * dy) ** 2
            if d > far: far, at = d, i
        if far > tol * tol:
            keep.add(at); stack += [(a, at), (at, b)]
    return [pts[i] for i in sorted(keep)]

out = {}
for f in json.load(open(sys.argv[1]))["features"]:
    code = f["properties"]["iso_3166_2"]
    if code[:3] not in ("US-", "CA-") or not f["geometry"]: continue
    g = f["geometry"]
    for poly in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
        for ring in poly:
            r = simplify(ring, COARSE if code[3:] in NORTH else FINE)
            if len(r) >= (8 if code[3:] in NORTH else 4): out.setdefault(code[3:], []).append([round(v, 3) for p in r for v in p[:2]])
json.dump(out, open(sys.argv[2], "w"), separators=(",", ":"))
print(len(out), "states and provinces")
