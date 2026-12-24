#!/usr/bin/env python3
"""Collects full road closures from the state feeds that are open to everyone.

Run: python3 tools/build-closures.py closures.json      (standard library only)

The feeds follow the US DOT's work zone data format (WZDx/CWZ) and come from its registry:
https://data.transportation.gov/d/69qe-yiui . Only closures of every lane that are under way or
start within 60 days are kept. A feed that fails is left out, so the page never says a state was
checked when it was not.
"""
import datetime as dt
import json
import sys
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

FEEDS = {
    'DE': 'https://wzdx.e-dot.com/del_dot_feed_wzdx_v4.1.geojson',
    'FL': 'https://api.depot.fdot.gov/wzdx-latest',
    'GA': 'https://us-datacloud.one.network/wzdxopenfeed?app_key=c4090b04-26de-c9ee-873b2bd9a38c',
    'IA': 'https://iowa-atms.cloud-q-free.com/api/rest/dataprism/wzdx/wzdxfeed',
    'ID': 'https://511.idaho.gov/api/wzdx',
    'IN': 'https://in.carsprogram.org/carsapi_v1/api/wzdx',
    'KS': 'https://ks.carsprogram.org/carsapi_v1/api/wzdx',
    'KY': 'https://storage.googleapis.com/kytc-its-2020-openrecords/public/feeds/WZDx/kytc_wzdx_v4.1.geojson',
    'LA': 'https://wzdx.e-dot.com/la_dot_d_feed_wzdx_v4.1.geojson',
    'MD': 'https://filter.ritis.org/wzdx_v4.1/mdot.geojson',
    'MN': 'https://mn.carsprogram.org/carsapi_v1/api/wzdx',
    'MO': 'https://traveler.modot.org/timconfig/feed/desktop/mo_wzdx.json',
    'MS': 'https://api.mdottraffic.com/prod/v3/data/wzdx',
    'ND': 'https://travelfiles.dot.nd.gov/geojson_nc/wzdx_geojson.json',
    'NH VT ME': 'https://api.dx.ne-compass.com/wzdx-latest/',
    'NJ': 'https://smartworkzones.njit.edu/nj/wzdx',
    'OK': 'https://oktraffic.org/api/Geojsons/workzones?&access_token=feOPynfHRJ5sdx8tf3IN5yOsGz89TAUuzHsN3V0jo1Fg41LcpoLhIRltaTPmDngD',
    'SD': 'https://sd.cdn.iteris-atis.com/wzdx/sd_wzdx_v1.geojson',
    'WA': 'https://wzdx.wsdot.wa.gov/api/v4/WorkZoneFeed',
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
            data = json.loads(r.read().decode('utf-8-sig'))
        return states, data, None
    except Exception as x:  # any failure means "not checked"
        return states, None, f'{type(x).__name__}: {x}'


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
            if p.get('vehicle_impact') != 'all-lanes-closed':
                continue
            start, end, pts = when(p.get('start_date')), when(p.get('end_date')), points(f.get('geometry'))
            if not pts or not start or start > HORIZON or (end and end < NOW):
                continue
            kept.append({'road': ', '.join(core.get('road_names') or []), 'dir': core.get('direction'), 'start': start.isoformat(),
                         'end': end.isoformat() if end else None, 'text': (core.get('description') or '')[:300], 'pts': pts})
        print(f'{states}: {len(feats)} events, updated {updated}, impacts {dict(impacts)}, kept {len(kept)}')
        for k in kept[:4]:
            print('   ', k['road'], '|', k['dir'], '|', k['start'][:16], '->', (k['end'] or '')[:16], '|', len(k['pts']), 'pts |', k['text'][:200].replace('\n', ' '))
        checked[states] = updated.isoformat() if updated else None
        out += [dict(k, state=states) for k in kept]
    json.dump({'made': NOW.isoformat(), 'checked': checked, 'closures': out}, open(path, 'w'), separators=(',', ':'))
    print(len(out), 'closures from', len(checked), 'feeds')


if __name__ == '__main__':
    main(sys.argv[1])
