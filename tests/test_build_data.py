"""Tester for sammenstillingen i tools/build_data.py (uten nett).
Kjør: python3 -m unittest discover -s tests -p 'test_*.py'
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import build_data as b  # noqa: E402


def firkant(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]


def vann(lnr, navn, geom):
    return {"type": "Feature", "geometry": geom,
            "properties": {"vatnlnr": lnr, "navn": navn, "hoyde": 100, "areal_km2": 0.25, "kommune": "Kristiansand"}}


SJO = {"type": "Polygon", "coordinates": [firkant(8.00, 58.20, 8.01, 58.21), firkant(8.004, 58.204, 8.006, 58.206)]}  # med øy
TJERN = {"type": "MultiPolygon", "coordinates": [[firkant(8.10, 58.30, 8.102, 58.302)]]}
NOKLER = {1: "Abbor", 2: "Ørret"}


def funn(lon, lat, key=1, aar=2020, u=10, ds="ds1"):
    return {"decimalLongitude": lon, "decimalLatitude": lat, "speciesKey": key, "year": aar,
            "coordinateUncertaintyInMeters": u, "datasetKey": ds}


class Geometri(unittest.TestCase):
    def test_punkt_i_vann_og_ikke_paa_oya(self):
        self.assertTrue(b.punkt_i_geom(8.002, 58.202, SJO))
        self.assertFalse(b.punkt_i_geom(8.005, 58.205, SJO))   # øya
        self.assertFalse(b.punkt_i_geom(8.02, 58.202, SJO))
        self.assertTrue(b.punkt_i_geom(8.101, 58.301, TJERN))

    def test_avstand_til_kant(self):
        # 0.0005 grader nord for nordkanten ~ 55 m
        d = b.avstand_til_kant_m(8.005, 58.2105, SJO)
        self.assertAlmostEqual(d, 55.3, delta=1.5)


class Bygg(unittest.TestCase):
    def setUp(self):
        self.vann = [vann(11, "Storvatn", SJO), vann(22, "Lilletjenn", TJERN), vann(33, "", TJERN)]

    def test_kobler_funn_til_vann_og_teller(self):
        f = [funn(8.002, 58.202, 1, 2001), funn(8.003, 58.203, 1, 2019), funn(8.002, 58.2025, 2, 2010, ds="ds2"),
             funn(8.101, 58.301, 2, 1990)]
        d = b.bygg(self.vann, f, NOKLER, {"ds1": "Artsobservasjoner", "ds2": "NINA"})
        p = {x["properties"]["id"]: x["properties"] for x in d["features"]}
        self.assertEqual(p[11]["arter"][0], {"art": "Abbor", "n": 2, "fra": 2001, "til": 2019})
        self.assertEqual(p[11]["arter"][1]["art"], "Ørret")
        self.assertEqual(p[11]["kilder"], ["ds1", "ds2"])
        self.assertEqual(d["meta"]["antallFunn"], 4)
        self.assertEqual(d["meta"]["kilder"], {"ds1": "Artsobservasjoner", "ds2": "NINA"})

    def test_funn_naer_bredden_tas_med_langt_unna_ikke(self):
        f = [funn(8.005, 58.2103), funn(8.005, 58.2130)]   # ~33 m og ~330 m nord for vannet
        d = b.bygg(self.vann, f, NOKLER, {})
        self.assertEqual(d["meta"]["antallFunn"], 1)

    def test_hopper_over_usikre_og_ukjente_arter(self):
        f = [funn(8.002, 58.202, u=5000), funn(8.002, 58.202, key=99), funn(8.002, 58.202, u=None)]
        d = b.bygg(self.vann, f, NOKLER, {})
        self.assertEqual(d["meta"]["antallFunn"], 1)

    def test_navnloese_vann_uten_funn_droppes(self):
        d = b.bygg(self.vann, [], NOKLER, {})
        self.assertEqual(sorted(x["properties"]["id"] for x in d["features"]), [11, 22])

    def test_koordinater_avrundes(self):
        g = b.avrund_geom({"type": "Polygon", "coordinates": [[[8.1234567, 58.7654321]]]})
        self.assertEqual(g["coordinates"], [[[8.12346, 58.76543]]])


if __name__ == "__main__":
    unittest.main()
