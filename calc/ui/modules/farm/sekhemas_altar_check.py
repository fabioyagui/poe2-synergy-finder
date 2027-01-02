"""Regressão offline do altar. Para testar capturas reais, SEKHEMAS_TEST_IMAGES."""

import os
import unittest
from pathlib import Path

import cv2
import numpy as np

if __package__:
    from . import sekhemas_altar as altar
else:
    import sekhemas_altar as altar


def _image(blue=(), green=(), cx=420):
    # Quadro de 720p. A origem é definida pelo botão, não pelo centro da tela.
    im = np.zeros((720, 1280, 3), np.uint8)
    im[422:430, cx-26:cx+25] = (60, 150, 225)
    for x in (cx-120, cx+120):
        im[325:408, x-16:x+16] = (24, 24, 46)
    im[243:399, cx-95:cx+95] = (23, 23, 32)
    for slots, color in [(blue, (30, 4, 4)), (green, (4, 30, 4))]:
        for x, y in slots:
            left, top = cx - 86 + 35*x, 257 + 35*y
            im[top:top+30, left:left+30] = color
    return im


def _ocr(im):
    if im.shape[1] == 360:
        return [("CONFIRM", 40, 20, 270, 45)]
    return [("20% increased maximum Honour", 310, 430, 520, 28),
            ("HONOURABLE SEAL RELIC", 255, 240, 325, 31),
            ("OF ENTITLEMENT", 600, 240, 284, 30),
            ("Relic", 555, 315, 88, 26),
            ("+34% to", 380, 385, 120, 27), ("Honour Resistance", 520, 385, 340, 27),
            ("Place this item on the Relic Altar", 230, 490, 660, 25)]


class AltarCheck(unittest.TestCase):
    def test_ignores_other_screens(self):
        self.assertIsNone(altar.read_altar(None, _ocr))
        self.assertFalse(altar.quick_altar(np.zeros((720, 1280, 3), np.uint8)))
        self.assertIsNone(altar.read_altar(_image(), lambda im: [("ENTER", 0, 0, 80, 20)]))

    def test_empty_and_obstruction(self):
        panel = _image(cx=885)
        self.assertEqual(altar.read_altar(panel, _ocr),
                         dict(kind="altar", cells=[], relic=None, clearGrid=True))
        panel[258:313, 800:925] = 0
        self.assertFalse(altar.read_altar(panel, _ocr)["clearGrid"])

    def test_same_mods_separate_positions(self):
        a, b = [(0, 1), (1, 1)], [(2, 1), (3, 1)]
        first, second = _image(a, b), _image(b, a)
        self.assertFalse(np.array_equal(altar.altar_signature(first), altar.altar_signature(second)))
        for panel, x in [(first, 2), (second, 0)]:
            # Cursor sobre a metade direita da peça.
            actual = altar.read_altar(panel, _ocr, [(420 + (x-1)*35) / 1280, 306 / 720])
            self.assertFalse(actual["clearGrid"])
            self.assertEqual(actual["cells"], [[0, 1], [1, 1], [2, 1], [3, 1]])
            self.assertEqual(actual["relic"], dict(base="Seal Relic", x=x, y=1,
                             name="HONOURABLE SEAL RELIC OF ENTITLEMENT",
                             mods=["+34% to Honour Resistance", "20% increased maximum Honour"]))
        self.assertIsNone(altar.read_altar(first, _ocr, [.90, .5])["relic"])

    def test_ambiguous_and_blocked(self):
        self.assertIsNone(altar.read_altar(_image(green=[(1, 2)]), _ocr)["relic"])
        self.assertIsNone(altar._anchor("Urn Relic", [(0, 2), (0, 3)], None))
        self.assertIsNone(altar._anchor("Seal Relic", [(3, 0), (4, 0)], None))
        for name, (w, h) in altar.SIZES.items():
            points = [(1 + x, y) for x in range(w) for y in range(h)]
            if w == 4:
                points = [(x, y + 1) for x, y in points]
            self.assertEqual(altar._anchor(name, points, None), points[0])

    def test_tooltip_arrives_after_hover(self):
        for green in ([], [(0, 0), (1, 0)]):
            panel = _image(green=green)
            before = altar.altar_signature(panel)
            # A descrição aparece acima da grade, sem mudar o destaque.
            panel[122:135, 245:485] = (218, 180, 175)
            after = altar.altar_signature(panel)
            changed = (cv2.absdiff(before, after) > 18).sum()
            if green:
                self.assertGreaterEqual(changed, 8)
            else:
                self.assertEqual(changed, 0)

    def test_wrapped_relic_quantity(self):
        for lines in (["19 %", "increased quan tity of Relics", "dropped by Monsters"],
                      ["19", "%increased quantity ofRelics dropped by Monsters"]):
            result = altar._description(["SEAL RELIC", "7% increased Movement Speed", *lines])
            self.assertEqual(result["mods"], ["7% increased Movement Speed",
                                              "19% increased quantity of Relics dropped by Monsters"])
        for amount in ("1O%", "1 9%", "%", "19", "19.5%"):
            self.assertIsNone(altar.relic_quantity(amount + " increased quantity of Relics dropped by Monsters"))
        self.assertIsNone(altar.relic_quantity("19% increased quantity of Keys dropped by Monsters"))

    @unittest.skipUnless(os.name == "nt" and os.getenv("SEKHEMAS_TEST_IMAGES"), "capturas opcionais")
    def test_captures(self):
        if __package__:
            from .sekhemas_windows import ocr
        else:
            from sekhemas_windows import ocr
        root = Path(os.environ["SEKHEMAS_TEST_IMAGES"])
        for name, count, clear in [("altar-empty.png", 0, True), ("altar-full.png", 18, True),
                                   ("altar-urn.png", 2, True), ("altar-covered.png", 4, False)]:
            if (root / name).is_file():
                with self.subTest(name=name):
                    result = altar.read_altar(cv2.imread(str(root / name)), ocr)
                    self.assertEqual(len(result["cells"]), count)
                    self.assertEqual(result["clearGrid"], clear)
        if (root / "altar-hover.png").is_file():
            item = altar.read_altar(cv2.imread(str(root / "altar-hover.png")), ocr)["relic"]
            self.assertEqual((item["base"], item["x"], item["y"]), ("Tapestry Relic", 0, 2))
            self.assertEqual(item["mods"], ["+34% TO HONOUR RESISTANCE", "20% INCREASED MAXIMUM HONOUR"])


if __name__ == "__main__":
    unittest.main()
