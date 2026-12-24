#!/usr/bin/env python3
"""Collects full road closures from the state feeds that are open to everyone.

Run: python3 tools/build-closures.py closures.json      (standard library only)

The feeds follow the US DOT's work zone data format (WZDx/CWZ) and come from its registry:
https://data.transportation.gov/d/69qe-yiui . Only closures of every lane that are under way or
start within 60 days are kept. Feeds that never say when a road is fully closed (Delaware, Georgia,
Kentucky, Louisiana, New Jersey and Washington in December 2026) are not listed. A feed that fails is left out, so the page never says a state was
checked when it was not.
"""
import datetime as dt
import gzip
import json
import re
import sys
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

FEEDS = {
    'FL': 'https://api.depot.fdot.gov/wzdx-latest',
    'IA': 'https://iowa-atms.cloud-q-free.com/api/rest/dataprism/wzdx/wzdxfeed',
    'ID': 'https://511.idaho.gov/api/wzdx',
    'IN': 'https://in.carsprogram.org/carsapi_v1/api/wzdx',
    'KS': 'https://ks.carsprogram.org/carsapi_v1/api/wzdx',
    'MD': 'https://filter.ritis.org/wzdx_v4.1/mdot.geojson',
    'MN': 'https://mn.carsprogram.org/carsapi_v1/api/wzdx',
    'MO': 'https://traveler.modot.org/timconfig/feed/desktop/mo_wzdx.json',
    'MS': 'https://api.mdottraffic.com/prod/v3/data/wzdx',
    'ND': 'https://travelfiles.dot.nd.gov/geojson_nc/wzdx_geojson.json',
    'NH VT ME': 'https://api.dx.ne-compass.com/wzdx-latest/',
    'OK': 'https://oktraffic.org/api/Geojsons/workzones?&access_token=feOPynfHRJ5sdx8tf3IN5yOsGz89TAUuzHsN3V0jo1Fg41LcpoLhIRltaTPmDngD',
    'SD': 'https://sd.cdn.iteris-atis.com/wzdx/sd_wzdx_v1.geojson',
    'WI': 'https://511wi.gov/api/wzdx',
}
NOW = dt.datetime.now(dt.timezone.utc)
HORIZON = NOW + dt.timedelta(days=60)


def when(text):
    try:
        t = dt.datetime.fromisoformat(str(text).replace('Z', '+00:00'))
        return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return None


def fetch(item):
    states, url = item
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'roadward-closures (github.com/jammicha/roadward)'})
        with urllib.request.urlopen(req, timeout=90) as r:
            body = r.read()
        data = json.loads((gzip.decompress(body) if body[:2] == b'\x1f\x8b' else body).decode('utf-8-sig'))
        return states, data, None
    except Exception as x:  # any failure means "not checked"
        return states, None, f'{type(x).__name__}: {x}'


# Some feeds leave the impact unknown and say it in words instead.
CLOSED = re.compile(r'\b(road|highway|bridge|route|street) (is |will be |remains )?closed\b|\ball lanes (are |will be )?(closed|blocked)\b|\bfull (road )?closure\b|\bclosed to (all )?(through )?traffic\b', re.I)
NOT_ROAD = re.compile(r'\bramps?\b|\brest area|\bweigh station|\bwelcome center|\bshoulders? closed|\bcrossroad', re.I)
SIDE_ROAD = re.compile(r'^(RP|OR) ')   # Missouri's names for ramps and outer roads


def full_closure(p, text):
    if NOT_ROAD.search(text):
        return False
    impact = p.get('vehicle_impact')
    return impact == 'all-lanes-closed' or (impact in (None, 'unknown') and bool(CLOSED.search(text)))


def points(geometry):
    g = geometry or {}
    c = g.get('coordinates') or []
    if g.get('type') == 'Point':
        c = [c]
    elif g.get('type') == 'MultiLineString':
        c = [p for line in c for p in line]
    return [[round(p[0], 5), round(p[1], 5)] for p in c if len(p) >= 2]


def main(path):
    out, checked = [], {}
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(fetch, FEEDS.items()))
    for states, data, error in results:
        if error:
            print(f'{states}: FAILED {error}')
            continue
        feats = data.get('features') or []
        info = data.get('feed_info') or data.get('road_event_feed_info') or {}
        updated = when(info.get('update_date'))
        impacts, kept = Counter(), []
        for f in feats:
            p = f.get('properties') or {}
            core = p.get('core_details') or p
            impacts[p.get('vehicle_impact')] += 1
            text = re.sub(r'\s+', ' ', core.get('description') or '').strip()
            names = [n.strip() for n in core.get('road_names') or [] if n and n.strip()]
            if core.get('event_type') == 'detour' or not names or any(SIDE_ROAD.match(n) for n in names):   # detours are drawn as events too
                continue
            if not full_closure(p, ' '.join(names) + ' ' + text):
                continue
            start, end, pts = when(p.get('start_date')), when(p.get('end_date')), points(f.get('geometry'))
            if len(pts) < 2 or not start or start > HORIZON or (end and end < NOW):
                continue
            if end and end > NOW + dt.timedelta(days=730):   # a stand-in for "not known"
                end = None
            kept.append({'road': ', '.join(names), 'dir': core.get('direction'), 'start': start.isoformat(),
                         'end': end.isoformat() if end else None, 'text': text[:240], 'pts': pts})
        print(f'{states}: {len(feats)} events, updated {updated}, impacts {dict(impacts)}, kept {len(kept)}')
        for k in kept[:3]:
            print('   ', k['road'], '|', k['dir'], '|', k['start'][:16], '->', (k['end'] or '')[:16], '|', len(k['pts']), 'pts |', k['pts'][0], k['pts'][-1], k['text'][:90])
        checked[states] = updated.isoformat() if updated else None
        out += [dict(k, state=states) for k in kept]
    json.dump({'made': NOW.isoformat(), 'checked': checked, 'closures': out}, open(path, 'w'), separators=(',', ':'))
    print(len(out), 'closures from', len(checked), 'feeds')


if __name__ == '__main__':
    main(sys.argv[1])
