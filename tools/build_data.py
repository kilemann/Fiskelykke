#!/usr/bin/env python3
"""Fiskelykke: bygger data/vann.geojson.

Henter innsjøer fra NVE (Innsjødatabase, lag 5) og fiskefunn fra GBIF
(som også har Artskart-data og NINAs innsjøregister), og kobler hvert funn
til innsjøen det ligger i (eller nær bredden av).

Bare standardbiblioteket, så det kjører i GitHub Actions uten installasjon.
Kjør: python3 tools/build_data.py [utfil]
"""
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

# Kristiansand og nabokommunene (lengde/bredde, WGS84)
BBOX = (7.00, 57.95, 8.50, 58.58)
MIN_AREAL_KM2 = 0.01          # 1 hektar
BREDDE_TOLERANSE_M = 60       # funn så nær bredden regnes til vannet
MAKS_USIKKERHET_M = 500       # funn med større posisjonsusikkerhet hoppes over
FORENKLING_GRADER = 0.00012   # ca. 7-13 m, holder fila liten

NVE_URL = "https://kart.nve.no/enterprise/rest/services/Innsjodatabase2/MapServer/5/query"
GBIF = "https://api.gbif.org/v1"
UA = "Fiskelykke/0.1 (https://github.com/kilemann/Fiskelykke)"

# Ferskvannsfisk aktuelle i Agder: vitenskapelig navn -> norsk navn
ARTER = {
    "Salmo trutta": "Ørret",
    "Salmo salar": "Laks",
    "Salvelinus alpinus": "Røye",
    "Salvelinus fontinalis": "Bekkerøye",
    "Oncorhynchus mykiss": "Regnbueørret",
    "Perca fluviatilis": "Abbor",
    "Esox lucius": "Gjedde",
    "Anguilla anguilla": "Ål",
    "Gasterosteus aculeatus": "Trepigget stingsild",
    "Pungitius pungitius": "Nipigget stingsild",
    "Coregonus lavaretus": "Sik",
    "Coregonus albula": "Lagesild",
    "Osmerus eperlanus": "Krøkle",
    "Rutilus rutilus": "Mort",
    "Carassius carassius": "Karuss",
    "Phoxinus phoxinus": "Ørekyt",
    "Abramis brama": "Brasme",
    "Alburnus alburnus": "Laue",
    "Scardinius erythrophthalmus": "Sørv",
    "Tinca tinca": "Suter",
    "Sander lucioperca": "Gjørs",
    "Lota lota": "Lake",
    "Thymallus thymallus": "Harr",
    "Leuciscus idus": "Vederbuk",
    "Squalius cephalus": "Stam",
    "Cyprinus carpio": "Karpe",
    "Gymnocephalus cernua": "Hork",
    "Platichthys flesus": "Skrubbe",
}


# ---------------------------------------------------------------- nett
def hent_json(url, params=None, forsok=4):
    if params:
        url += "?" + urllib.parse.urlencode(params, doseq=True)
    for i in range(forsok):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if i == forsok - 1:
                raise
            print(f"  feil ({e}), prøver igjen …", file=sys.stderr)
            time.sleep(3 * (i + 1))


# ---------------------------------------------------------------- geometri (ren python)
def _i_ring(x, y, ring):
    inne = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inne = not inne
        j = i
    return inne


def polygoner(geom):
    """Gir lista av polygoner (hver: [ytre ring, hull …]) for Polygon/MultiPolygon."""
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []


def punkt_i_geom(lon, lat, geom):
    for poly in polygoner(geom):
        if poly and _i_ring(lon, lat, poly[0]) and not any(_i_ring(lon, lat, h) for h in poly[1:]):
            return True
    return False


def _meter_per_grad(lat):
    return 111_320.0 * math.cos(math.radians(lat)), 110_574.0


def avstand_til_kant_m(lon, lat, geom):
    """Korteste avstand (meter) fra punktet til en kant i geometrien."""
    mx, my = _meter_per_grad(lat)
    best = math.inf
    for poly in polygoner(geom):
        for ring in poly:
            for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                ax, ay = (x1 - lon) * mx, (y1 - lat) * my
                bx, by = (x2 - lon) * mx, (y2 - lat) * my
                dx, dy = bx - ax, by - ay
                ll = dx * dx + dy * dy
                t = 0.0 if ll == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / ll))
                px, py = ax + t * dx, ay + t * dy
                best = min(best, math.hypot(px, py))
    return best


def bbox_for(geom):
    xs, ys = [], []
    for poly in polygoner(geom):
        for ring in poly:
            for p in ring:
                xs.append(p[0])
                ys.append(p[1])
    return min(xs), min(ys), max(xs), max(ys)


class Rutenett:
    """Enkel romlig indeks: hvilke innsjøer kan ligge nær et punkt."""

    def __init__(self, vann, celle=0.02):
        self.celle = celle
        self.ruter = {}
        mx, my = _meter_per_grad(58.2)
        self.pad = (BREDDE_TOLERANSE_M / mx, BREDDE_TOLERANSE_M / my)
        for i, v in enumerate(vann):
            x0, y0, x1, y1 = v["_bbox"]
            for cx in range(int((x0 - self.pad[0]) // celle), int((x1 + self.pad[0]) // celle) + 1):
                for cy in range(int((y0 - self.pad[1]) // celle), int((y1 + self.pad[1]) // celle) + 1):
                    self.ruter.setdefault((cx, cy), []).append(i)

    def kandidater(self, lon, lat):
        return self.ruter.get((int(lon // self.celle), int(lat // self.celle)), [])


def finn_vann(lon, lat, vann, nett):
    """Indeks til innsjøen punktet ligger i, ellers nærmeste innenfor toleransen, ellers None."""
    nermest, nermest_d = None, math.inf
    for i in nett.kandidater(lon, lat):
        v = vann[i]
        x0, y0, x1, y1 = v["_bbox"]
        if not (x0 - nett.pad[0] <= lon <= x1 + nett.pad[0] and y0 - nett.pad[1] <= lat <= y1 + nett.pad[1]):
            continue
        if punkt_i_geom(lon, lat, v["geometry"]):
            return i
        d = avstand_til_kant_m(lon, lat, v["geometry"])
        if d <= BREDDE_TOLERANSE_M and d < nermest_d:
            nermest, nermest_d = i, d
    return nermest


# ---------------------------------------------------------------- avrunding
def avrund_geom(geom, des=5):
    def r(c):
        if isinstance(c[0], (int, float)):
            return [round(c[0], des), round(c[1], des)]
        return [r(x) for x in c]
    return {"type": geom["type"], "coordinates": r(geom["coordinates"])}


# ---------------------------------------------------------------- henting
def hent_innsjoer():
    vann, offset, side = [], 0, 2000
    while True:
        d = hent_json(NVE_URL, {
            "where": f"areal_km2 >= {MIN_AREAL_KM2}",
            "geometry": ",".join(map(str, BBOX)),
            "geometryType": "esriGeometryEnvelope",
            "inSR": 4326, "outSR": 4326,
            "spatialRel": "esriSpatialRelIntersects",
            "outFields": "vatnlnr,navn,hoyde,areal_km2,kommune",
            "returnGeometry": "true",
            "maxAllowableOffset": FORENKLING_GRADER,
            "orderByFields": "objectid",
            "resultOffset": offset, "resultRecordCount": side,
            "f": "geojson",
        })
        feats = d.get("features", [])
        for f in feats:
            if f.get("geometry"):
                vann.append(f)
        print(f"  NVE: {len(vann)} innsjøer")
        if len(feats) < side:
            return vann
        offset += side


def slaa_opp_arter():
    nokler = {}
    for sci, norsk in ARTER.items():
        m = hent_json(f"{GBIF}/species/match", {"name": sci, "rank": "SPECIES", "strict": "true"})
        if m.get("usageKey") and m.get("matchType") in ("EXACT", "FUZZY"):
            key = m.get("acceptedUsageKey") or m["usageKey"]
            nokler[key] = norsk
        else:
            print(f"  fant ikke {sci} i GBIF", file=sys.stderr)
    return nokler


def hent_funn(nokler):
    x0, y0, x1, y1 = BBOX
    wkt = f"POLYGON(({x0} {y0},{x1} {y0},{x1} {y1},{x0} {y1},{x0} {y0}))"
    funn, offset = [], 0
    while True:
        d = hent_json(f"{GBIF}/occurrence/search", {
            "taxonKey": list(nokler), "geometry": wkt,
            "hasCoordinate": "true", "hasGeospatialIssue": "false",
            "occurrenceStatus": "PRESENT", "limit": 300, "offset": offset,
        })
        funn.extend(d.get("results", []))
        print(f"  GBIF: {len(funn)} av {d.get('count')} funn")
        if d.get("endOfRecords") or not d.get("results") or offset + 300 >= 100_000:
            return funn
        offset += 300


def norsk_navn(funn, nokler):
    for k in ("acceptedTaxonKey", "speciesKey", "taxonKey"):
        if funn.get(k) in nokler:
            return nokler[funn[k]]
    return None


# ---------------------------------------------------------------- sammenstilling
def bygg(vann, funn, nokler, datasett_navn):
    for v in vann:
        v["_bbox"] = bbox_for(v["geometry"])
        v["_arter"] = {}
        v["_kilder"] = set()
    nett = Rutenett(vann)
    koblet = 0
    for f in funn:
        art = norsk_navn(f, nokler)
        lon, lat = f.get("decimalLongitude"), f.get("decimalLatitude")
        if art is None or lon is None or lat is None:
            continue
        u = f.get("coordinateUncertaintyInMeters")
        if u is not None and u > MAKS_USIKKERHET_M:
            continue
        i = finn_vann(lon, lat, vann, nett)
        if i is None:
            continue
        koblet += 1
        a = vann[i]["_arter"].setdefault(art, {"n": 0, "fra": None, "til": None})
        a["n"] += 1
        aar = f.get("year")
        if isinstance(aar, int):
            a["fra"] = aar if a["fra"] is None else min(a["fra"], aar)
            a["til"] = aar if a["til"] is None else max(a["til"], aar)
        if f.get("datasetKey"):
            vann[i]["_kilder"].add(f["datasetKey"])

    ut, brukte_kilder = [], set()
    for v in vann:
        p = v.get("properties") or {}
        navn = (p.get("navn") or "").strip()
        if not navn and not v["_arter"]:
            continue  # navnløse småvann uten funn tas ikke med
        brukte_kilder |= v["_kilder"]
        arter = sorted(({"art": k, **d} for k, d in v["_arter"].items()), key=lambda x: (-x["n"], x["art"]))
        ut.append({
            "type": "Feature",
            "geometry": avrund_geom(v["geometry"]),
            "properties": {
                "id": p.get("vatnlnr"),
                "navn": navn or None,
                "kommune": p.get("kommune"),
                "hoyde": p.get("hoyde"),
                "areal": round(p["areal_km2"], 3) if p.get("areal_km2") is not None else None,
                "arter": arter,
                "kilder": sorted(v["_kilder"]),
            },
        })
    meta = {
        "laget": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "bbox": list(BBOX),
        "antallVann": len(ut),
        "antallFunn": koblet,
        "kilder": {k: datasett_navn.get(k, k) for k in sorted(brukte_kilder)},
    }
    return {"type": "FeatureCollection", "meta": meta, "features": ut}


def hent_datasett_navn(nokler):
    navn = {}
    for k in nokler:
        try:
            navn[k] = hent_json(f"{GBIF}/dataset/{k}").get("title", k)
        except Exception:  # noqa: BLE001
            navn[k] = k
    return navn


def main():
    utfil = sys.argv[1] if len(sys.argv) > 1 else "data/vann.geojson"
    print("Henter innsjøer fra NVE …")
    vann = hent_innsjoer()
    print("Slår opp arter i GBIF …")
    nokler = slaa_opp_arter()
    print("Henter fiskefunn fra GBIF …")
    funn = hent_funn(nokler)
    kilder = sorted({f["datasetKey"] for f in funn if f.get("datasetKey")})
    print(f"Henter navn på {len(kilder)} datasett …")
    data = bygg(vann, funn, nokler, hent_datasett_navn(kilder))
    if data["meta"]["antallVann"] < 50:
        sys.exit(f"For få vann ({data['meta']['antallVann']}), lagrer ikke.")
    with open(utfil, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"Skrev {utfil}: {data['meta']['antallVann']} vann, {data['meta']['antallFunn']} funn koblet.")


if __name__ == "__main__":
    main()
