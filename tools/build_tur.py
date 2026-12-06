#!/usr/bin/env python3
"""Fiskelykke: bygger data/tur.geojson (kartlaget «Tur»).

Turmål (parkering, gapahuk, bålplass, utsikt, badeplass, hytte, rasteplass, toalett,
teltplass, servering, brygge, topper) og merkede fotruter nær vannene i data/vann.geojson.

Kilder:
- Kartverket Turrutebasen (WFS wfs.turogfriluftsruter): app:Fotrute og app:RuteInfoPunkt
- OpenStreetMap via Overpass

Turmål tas med innen 500 m fra et vann (parkering 1000 m). Fotruter tas med hvis de
kommer innen 500 m fra et vann. Feiler én kilde, brukes den andre.

Kjør: python3 tools/build_tur.py [vannfil] [utfil]
"""
import json
import math
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

sys.path.insert(0, __import__("os").path.dirname(__file__))
import build_data as bd  # noqa: E402

MAKS_M = 500
MAKS_PARKERING_M = 1000
DUBLETT_M = 60
FORENKLE_M = 8

WFS = "https://wfs.geonorge.no/skwms1/wfs.turogfriluftsruter"
OVERPASS = "https://overpass-api.de/api/interpreter"

# SOSI-kodeliste FriluftslivTilrettelegging (SOSI Friluftsliv 4.5, 7.2.2.27) -> vår kategori
TILRETTELEGGING = {
    4: "rasteplass", 6: "brygge", 7: "bal", 12: "hytte", 14: "servering", 22: "parkering",
    32: "teltplass", 35: "toalett", 37: "gapahuk", 38: "bad", 41: "bad", 42: "hytte",
    43: "hytte", 44: "hytte", 45: "gapahuk", 46: "utsikt",
}
KATEGORIER = ["parkering", "gapahuk", "bal", "utsikt", "bad", "hytte", "rasteplass",
              "toalett", "teltplass", "servering", "brygge", "topp"]


# ---------------------------------------------------------------- hjelpere
def avstand_m(lon1, lat1, lon2, lat2):
    mx, my = bd._meter_per_grad((lat1 + lat2) / 2)
    return math.hypot((lon2 - lon1) * mx, (lat2 - lat1) * my)


def naermeste_vann(lon, lat, vann, nett, maks_m):
    """(indeks, meter) til nærmeste vann innen maks_m, ellers (None, None). Inne i vannet = 0 m."""
    best, best_d = None, math.inf
    for i in nett.kandidater(lon, lat):
        v = vann[i]
        x0, y0, x1, y1 = v["_bbox"]
        if not (x0 - nett.pad[0] <= lon <= x1 + nett.pad[0] and y0 - nett.pad[1] <= lat <= y1 + nett.pad[1]):
            continue
        d = 0.0 if bd.punkt_i_geom(lon, lat, v["geometry"]) else bd.avstand_til_kant_m(lon, lat, v["geometry"])
        if d < best_d:
            best, best_d = i, d
    return (best, best_d) if best is not None and best_d <= maks_m else (None, None)


def forenkle(punkter, tol_m=FORENKLE_M):
    """Douglas–Peucker på [lon, lat]-punkter, toleranse i meter."""
    if len(punkter) < 3:
        return punkter
    mx, my = bd._meter_per_grad(punkter[0][1])
    xy = [(p[0] * mx, p[1] * my) for p in punkter]
    behold = [False] * len(punkter)
    behold[0] = behold[-1] = True
    stakk = [(0, len(punkter) - 1)]
    while stakk:
        a, b = stakk.pop()
        (ax, ay), (bx, by) = xy[a], xy[b]
        dx, dy = bx - ax, by - ay
        ll = math.hypot(dx, dy) or 1e-9
        maks, idx = -1.0, -1
        for i in range(a + 1, b):
            d = abs(dy * (xy[i][0] - ax) - dx * (xy[i][1] - ay)) / ll
            if d > maks:
                maks, idx = d, i
        if maks > tol_m:
            behold[idx] = True
            stakk += [(a, idx), (idx, b)]
    return [p for p, k in zip(punkter, behold) if k]


def lonlat(a, b):
    """WFS med EPSG:4326 gir bredde først. Området vårt (bredde 57-59, lengde 7-9) gjør det entydig."""
    return (b, a) if a > 50 else (a, b)


# ---------------------------------------------------------------- Turrutebasen (GML)
def _lokal(tag):
    return tag.rsplit("}", 1)[-1]


def _hent_wfs(type_navn):
    x0, y0, x1, y1 = bd.BBOX
    medlemmer, start, side = [], 0, 5000
    while True:
        params = {
            "service": "WFS", "version": "2.0.0", "request": "GetFeature", "typeNames": type_navn,
            "srsName": "urn:ogc:def:crs:EPSG::4326",
            "bbox": f"{y0},{x0},{y1},{x1},urn:ogc:def:crs:EPSG::4326",
            "count": side, "startIndex": start,
        }
        url = WFS + "?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers={"User-Agent": bd.UA})
        for forsok in range(4):
            try:
                with urllib.request.urlopen(req, timeout=180) as r:
                    rot = ET.parse(r).getroot()
                break
            except Exception as e:  # noqa: BLE001
                if forsok == 3:
                    raise
                print(f"  WFS-feil ({e}), prøver igjen …", file=sys.stderr)
                time.sleep(5 * (forsok + 1))
        if _lokal(rot.tag) == "ExceptionReport":
            raise RuntimeError(ET.tostring(rot, encoding="unicode")[:500])
        nye = [list(m)[0] for m in rot if _lokal(m.tag) == "member" and len(m)]
        medlemmer += nye
        print(f"  Turrutebasen {type_navn}: {len(medlemmer)}")
        if len(nye) < side:
            return medlemmer
        start += side


def _koordinater(el, dim=2):
    """Alle koordinatlister ([lon, lat]) i et GML-element: én per pos/posList.
    srsDimension kan stå på posList eller på geometrien over, og arves nedover."""
    dim = int(el.get("srsDimension") or el.get("dimension") or dim)
    n = _lokal(el.tag)
    if n in ("pos", "posList"):
        if not (el.text or "").strip():
            return []
        tall = [float(t) for t in el.text.split()]
        return [[list(lonlat(tall[i], tall[i + 1])) for i in range(0, len(tall) - dim + 1, dim)]]
    ut = []
    for barn in el:
        ut += _koordinater(barn, dim)
    return ut


def _tekst(el, *navn):
    for e in el.iter():
        if _lokal(e.tag) in navn and (e.text or "").strip():
            return e.text.strip()
    return None


def tolk_ruteinfopunkt(el):
    kode = _tekst(el, "tilrettelegging")
    try:
        kat = TILRETTELEGGING.get(int(kode))
    except (TypeError, ValueError):
        kat = None
    pos = _koordinater(el)
    if not kat or not pos or not pos[0]:
        return None
    lon, lat = pos[0][0]
    navn = _tekst(el, "informasjon")
    if navn and len(navn) > 80:
        navn = navn[:77] + "…"
    return {"kat": kat, "navn": navn, "lon": lon, "lat": lat, "kilde": "Turrutebasen"}


def tolk_fotrute(el):
    linjer = [l for l in _koordinater(el) if len(l) >= 2]
    if not linjer:
        return None
    navn = _tekst(el, "rutenavn", "navn")
    if navn and navn.strip().lower() == "ukjent":
        navn = None
    nr = _tekst(el, "rutenummer")
    if nr and nr.startswith("F_"):
        nr = None  # internt løpenummer i Turrutebasen, ikke et rutenummer
    merking = _tekst(el, "merking")
    gradering = (_tekst(el, "gradering") or "").strip().upper()[:1] or None  # G/B/R/S (Merkehåndboka), I = ikke gradert
    return {"linjer": linjer, "navn": navn, "nr": nr, "merking": merking, "gradering": gradering if gradering in ("G", "B", "R", "S") else None}


# ---------------------------------------------------------------- OpenStreetMap
def _overpass_sporring():
    x0, y0, x1, y1 = bd.BBOX
    b = f"({y0},{x0},{y1},{x1})"
    deler = [
        'nwr["amenity"="parking"]["access"!~"^(private|customers|no)$"]',
        'nwr["amenity"="shelter"]',
        'nwr["leisure"="firepit"]',
        'nwr["amenity"="bbq"]',
        'nwr["tourism"="viewpoint"]',
        'nwr["leisure"="bathing_place"]',
        'nwr["natural"="beach"]',
        'nwr["tourism"~"^(wilderness_hut|alpine_hut)$"]',
        'nwr["tourism"="picnic_site"]',
        'nwr["amenity"="toilets"]',
        'nwr["tourism"="camp_site"]',
        'node["natural"="peak"]["name"]',
    ]
    return "[out:json][timeout:180];(" + "".join(f"{d}{b};" for d in deler) + ");out center tags;"


def osm_kategori(t):
    if t.get("amenity") == "parking":
        return "parkering"
    if t.get("amenity") == "shelter":
        st = t.get("shelter_type", "")
        if st in ("public_transport", "parking", "field_shelter", "changing_rooms"):
            return None
        return "gapahuk"
    if t.get("leisure") == "firepit" or t.get("amenity") == "bbq":
        return "bal"
    if t.get("tourism") == "viewpoint":
        return "utsikt"
    if t.get("leisure") == "bathing_place" or t.get("natural") == "beach":
        return "bad"
    if t.get("tourism") in ("wilderness_hut", "alpine_hut"):
        return "hytte"
    if t.get("tourism") == "picnic_site":
        return "rasteplass"
    if t.get("amenity") == "toilets":
        return "toalett"
    if t.get("tourism") == "camp_site":
        return "teltplass"
    if t.get("natural") == "peak":
        return "topp"
    return None


def hent_osm():
    data = urllib.parse.urlencode({"data": _overpass_sporring()}).encode()
    for forsok in range(4):
        try:
            req = urllib.request.Request(OVERPASS, data=data, headers={"User-Agent": bd.UA})
            with urllib.request.urlopen(req, timeout=240) as r:
                d = json.load(r)
            break
        except Exception as e:  # noqa: BLE001
            if forsok == 3:
                raise
            print(f"  Overpass-feil ({e}), prøver igjen …", file=sys.stderr)
            time.sleep(20 * (forsok + 1))
    ut = []
    for el in d.get("elements", []):
        t = el.get("tags", {})
        kat = osm_kategori(t)
        lat = el.get("lat", el.get("center", {}).get("lat"))
        lon = el.get("lon", el.get("center", {}).get("lon"))
        if not kat or lat is None or lon is None:
            continue
        navn = t.get("name")
        if kat == "topp" and t.get("ele"):
            navn = f"{navn} ({t['ele']} moh.)"
        ut.append({"kat": kat, "navn": navn, "lon": lon, "lat": lat, "kilde": "OpenStreetMap"})
    print(f"  OpenStreetMap: {len(ut)} turmål")
    return ut


# ---------------------------------------------------------------- sammenstilling
def bygg_tur(vann_fc, punkter, ruter):
    vann = []
    for f in vann_fc["features"]:
        vann.append({"geometry": f["geometry"], "_bbox": bd.bbox_for(f["geometry"]),
                     "id": f["properties"]["id"], "navn": f["properties"].get("navn")})
    nett = bd.Rutenett(vann, pad_m=MAKS_PARKERING_M)
    nett_rute = bd.Rutenett(vann, pad_m=MAKS_M)

    # Med navn først, så de vinner over dubletter uten navn
    punkter = sorted(punkter, key=lambda p: (p["navn"] is None, p["kilde"] != "OpenStreetMap"))
    valgt, features = [], []
    for p in punkter:
        maks = MAKS_PARKERING_M if p["kat"] == "parkering" else MAKS_M
        i, d = naermeste_vann(p["lon"], p["lat"], vann, nett, maks)
        if i is None:
            continue
        if any(q["kat"] == p["kat"] and avstand_m(p["lon"], p["lat"], q["lon"], q["lat"]) < DUBLETT_M for q in valgt):
            continue
        valgt.append(p)
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(p["lon"], 5), round(p["lat"], 5)]},
            "properties": {"kat": p["kat"], "navn": p["navn"], "kilde": p["kilde"],
                           "vann": vann[i]["id"], "vannNavn": vann[i]["navn"], "m": int(round(d / 10) * 10)},
        })

    antall_ruter = 0
    for r in ruter:
        naer = [l for l in r["linjer"] if any(naermeste_vann(x, y, vann, nett_rute, MAKS_M)[0] is not None for x, y in l[:: max(1, len(l) // 40)] + [l[-1]])]
        if not naer:
            continue
        antall_ruter += 1
        linjer = [[[round(x, 5), round(y, 5)] for x, y in forenkle(l)] for l in naer]
        features.append({
            "type": "Feature",
            "geometry": {"type": "MultiLineString", "coordinates": linjer} if len(linjer) > 1 else {"type": "LineString", "coordinates": linjer[0]},
            "properties": {"kat": "rute", "navn": r["navn"], "nr": r["nr"], "merking": r["merking"], "gradering": r.get("gradering"), "kilde": "Turrutebasen"},
        })

    teller = {k: 0 for k in KATEGORIER}
    for f in features:
        if f["properties"]["kat"] in teller:
            teller[f["properties"]["kat"]] += 1
    meta = {"laget": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"), "turmal": sum(teller.values()),
            "ruter": antall_ruter, "perKategori": teller}
    return {"type": "FeatureCollection", "meta": meta, "features": features}


def main():
    vannfil = sys.argv[1] if len(sys.argv) > 1 else "data/vann.geojson"
    utfil = sys.argv[2] if len(sys.argv) > 2 else "data/tur.geojson"
    with open(vannfil, encoding="utf-8") as fh:
        vann_fc = json.load(fh)

    punkter, ruter, kilder, feil = [], [], [], []
    try:
        print("Henter tilrettelegging fra Turrutebasen …")
        p = [x for x in (tolk_ruteinfopunkt(m) for m in _hent_wfs("app:RuteInfoPunkt")) if x]
        punkter += p
        print(f"  {len(p)} punkter med kjent type")
        print("Henter fotruter fra Turrutebasen …")
        ruter = [x for x in (tolk_fotrute(m) for m in _hent_wfs("app:Fotrute")) if x]
        print(f"  {len(ruter)} fotruter; med navn: {sum(1 for r in ruter if r['navn'])}")
        kilder.append("Kartverket Turrutebasen")
    except Exception as e:  # noqa: BLE001
        feil.append(f"Turrutebasen: {e}")
        print("  FEIL Turrutebasen:", e, file=sys.stderr)
    try:
        print("Henter turmål fra OpenStreetMap …")
        punkter += hent_osm()
        kilder.append("© OpenStreetMap-bidragsytere (ODbL)")
    except Exception as e:  # noqa: BLE001
        feil.append(f"OpenStreetMap: {e}")
        print("  FEIL OpenStreetMap:", e, file=sys.stderr)

    if not kilder:
        sys.exit("Ingen kilder svarte, lagrer ikke tur.geojson.")
    data = bygg_tur(vann_fc, punkter, ruter)
    data["meta"]["kilder"] = kilder
    if feil:
        data["meta"]["feil"] = [f[:200] for f in feil]
    with open(utfil, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"Skrev {utfil}: {data['meta']['turmal']} turmål, {data['meta']['ruter']} ruter. {data['meta']['perKategori']}")


if __name__ == "__main__":
    main()
