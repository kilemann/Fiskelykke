"""Tester for tools/build_tur.py (uten nett)."""
import os
import sys
import unittest
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import build_tur as bt  # noqa: E402

GML = "http://www.opengis.net/gml/3.2"
APP = "http://skjema.geonorge.no/SOSI/produktspesifikasjon/TurOgFriluftsruter/5.0"

PUNKT = f"""<app:RuteInfoPunkt xmlns:app="{APP}" xmlns:gml="{GML}">
  <app:posisjon><gml:Point srsDimension="2"><gml:pos>58.2005 8.0010</gml:pos></gml:Point></app:posisjon>
  <app:tilrettelegging>45</app:tilrettelegging><app:informasjon>Gapahuk ved Lonevann</app:informasjon>
</app:RuteInfoPunkt>"""
RUTE = f"""<app:Fotrute xmlns:app="{APP}" xmlns:gml="{GML}">
  <app:senterlinje><gml:LineString srsDimension="3"><gml:posList>58.20 8.00 10 58.201 8.002 11 58.202 8.004 12</gml:posList></gml:LineString></app:senterlinje>
  <app:fotruteInfo><app:FotruteInfo><app:rutenavn>Lonevannsløypa</app:rutenavn><app:rutenummer>12</app:rutenummer></app:FotruteInfo></app:fotruteInfo>
</app:Fotrute>"""


def firkant(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]


VANN = {"features": [{"geometry": {"type": "Polygon", "coordinates": [firkant(8.000, 58.195, 8.006, 58.199)]},
                      "properties": {"id": 7, "navn": "Lonevann"}}]}


class Tolking(unittest.TestCase):
    def test_ruteinfopunkt_gapahuk_og_akserekkefolge(self):
        p = bt.tolk_ruteinfopunkt(ET.fromstring(PUNKT))
        self.assertEqual(p["kat"], "gapahuk")
        self.assertEqual((p["lon"], p["lat"]), (8.001, 58.2005))
        self.assertEqual(p["navn"], "Gapahuk ved Lonevann")

    def test_ukjent_tilrettelegging_hoppes_over(self):
        self.assertIsNone(bt.tolk_ruteinfopunkt(ET.fromstring(PUNKT.replace(">45<", ">18<"))))

    def test_fotrute_3d_poslist_og_navn(self):
        r = bt.tolk_fotrute(ET.fromstring(RUTE))
        self.assertEqual(r["linjer"], [[[8.0, 58.2], [8.002, 58.201], [8.004, 58.202]]])
        self.assertEqual((r["navn"], r["nr"]), ("Lonevannsløypa", "12"))
        self.assertIsNone(r["gradering"])
        rb = bt.tolk_fotrute(ET.fromstring(RUTE.replace("</app:rutenummer>", "</app:rutenummer><app:gradering>B</app:gradering>")))
        self.assertEqual(rb["gradering"], "B")
        ri = bt.tolk_fotrute(ET.fromstring(RUTE.replace("</app:rutenummer>", "</app:rutenummer><app:gradering>I</app:gradering>")))
        self.assertIsNone(ri["gradering"])

    def test_fotrute_ukjent_navn_og_internt_nummer_fjernes(self):
        x = RUTE.replace("Lonevannsløypa", "Ukjent").replace(">12<", ">F_20180618<")
        r = bt.tolk_fotrute(ET.fromstring(x))
        self.assertEqual((r["navn"], r["nr"]), (None, None))

    def test_osm_kategorier(self):
        self.assertEqual(bt.osm_kategori({"amenity": "shelter", "shelter_type": "lean_to"}), "gapahuk")
        self.assertIsNone(bt.osm_kategori({"amenity": "shelter", "shelter_type": "public_transport"}))
        self.assertEqual(bt.osm_kategori({"leisure": "firepit"}), "bal")
        self.assertEqual(bt.osm_kategori({"natural": "beach"}), "bad")
        self.assertEqual(bt.osm_kategori({"tourism": "wilderness_hut"}), "hytte")
        self.assertIsNone(bt.osm_kategori({"shop": "bakery"}))

    def test_sporring_har_bbox_i_riktig_rekkefolge(self):
        q = bt._overpass_sporring()
        self.assertIn("(57.95,7.0,58.58,8.5)", q)
        self.assertTrue(q.startswith("[out:json]") and q.endswith("out center tags;"))


class Forenkle(unittest.TestCase):
    def test_rett_linje_blir_to_punkter_knekk_beholdes(self):
        rett = [[8.0 + i * 0.0001, 58.2] for i in range(20)]
        self.assertEqual(len(bt.forenkle(rett)), 2)
        knekk = rett + [[8.0019, 58.205]]
        self.assertEqual(len(bt.forenkle(knekk)), 3)


class Bygg(unittest.TestCase):
    def test_turmal_innen_grense_dubletter_og_parkering(self):
        punkter = [
            {"kat": "gapahuk", "navn": None, "lon": 8.003, "lat": 58.2005, "kilde": "Turrutebasen"},      # ~170 m nord
            {"kat": "gapahuk", "navn": "Lonehuken", "lon": 8.0032, "lat": 58.2006, "kilde": "OpenStreetMap"},  # dublett, har navn
            {"kat": "utsikt", "navn": "Langt unna", "lon": 8.003, "lat": 58.210, "kilde": "OpenStreetMap"},    # ~1,2 km
            {"kat": "parkering", "navn": None, "lon": 8.003, "lat": 58.206, "kilde": "OpenStreetMap"},       # ~780 m
            {"kat": "bad", "navn": None, "lon": 8.003, "lat": 58.197, "kilde": "OpenStreetMap"},             # i vannet
        ]
        d = bt.bygg_tur(VANN, punkter, [])
        p = [f["properties"] for f in d["features"]]
        self.assertEqual(sorted(x["kat"] for x in p), ["bad", "gapahuk", "parkering"])
        gap = next(x for x in p if x["kat"] == "gapahuk")
        self.assertEqual((gap["navn"], gap["vann"], gap["vannNavn"]), ("Lonehuken", 7, "Lonevann"))
        self.assertEqual(next(x for x in p if x["kat"] == "bad")["m"], 0)
        self.assertEqual(d["meta"]["turmal"], 3)

    def test_ruter_naer_vann_tas_med(self):
        naer = {"linjer": [[[8.0, 58.2], [8.004, 58.202]]], "navn": "Lonevannsløypa", "nr": None, "merking": None}
        fjern = {"linjer": [[[8.3, 58.4], [8.31, 58.41]]], "navn": "Fjern", "nr": None, "merking": None}
        d = bt.bygg_tur(VANN, [], [naer, fjern])
        self.assertEqual([f["properties"]["navn"] for f in d["features"]], ["Lonevannsløypa"])
        self.assertEqual(d["meta"]["ruter"], 1)


if __name__ == "__main__":
    unittest.main()
