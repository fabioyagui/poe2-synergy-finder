"""Testes com imagens sintéticas. Use --windows para executar também o OCR local."""
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import numpy as np

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from modules.farm import stash_catalog_ocr as ocr
from modules.farm.stash_catalog import _item

LIVE_OCR = "--windows" in sys.argv
if LIVE_OCR:
    sys.argv.remove("--windows")

WHITE, YELLOW, BLUE = (230, 230, 230), (127, 255, 255), (255, 136, 136)
RUBY = [("BLIGHT SHARD", YELLOW), ("RUBY", YELLOW), ("ITEM LEVEL: 82", WHITE),
        ("17% INCREASED CRITICAL DAMAGE BONUS", BLUE), ("+2 TO MAXIMUM RAGE", BLUE)]
SEAL = [("HASTY SEAL RELIC OF INSIGHT", BLUE), ("ITEM LEVEL: 81", WHITE),
        ("7% INCREASED MOVEMENT SPEED", BLUE), ("MONSTERS DROP 15% MORE RELICS", BLUE)]
BARYA = [("DJINN BARYA", WHITE), ("AREA LEVEL: 80", WHITE), ("NUMBER OF TRIALS: 4", WHITE),
         ("ITEM LEVEL: 86", WHITE)]


def interpret(lines, cursor=(350, 320), second=None):
    screen = np.zeros((1080, 1920, 3), np.uint8)
    rows = []
    for group, x in [(lines, 350), (second or [], 850)]:
        for i, (label, bgr) in enumerate(group):
            y = 100 + i * 26
            screen[y:y + 16, x-100:x+100] = bgr
            rows.append((label, x-100, y, x+100, y+16))
    return ocr._interpret(screen, rows, cursor, 1080)


class HoverTest(unittest.TestCase):
    def test_bases(self):
        for family, names in ocr._BASES.items():
            for name in names:
                self.assertEqual(ocr._title(name.upper()), (family, name, name))
        for other in ("Ruby Ring", "Emerald Charm", "Sapphire Flask", "Seal", "Relic Altar"):
            self.assertIsNone(ocr._title(other))

    def test_items(self):
        for lines, expected in (
            (RUBY, ("Rare", "Blight Shard\nRuby", "17%", "+2 TO MAXIMUM RAGE")),
            (SEAL, ("Magic", "Hasty Seal Relic of Insight", "7%", "15%")),
            (BARYA, ("Normal", "Djinn Barya", "Area Level: 80", "Number of Trials: 4", "Item Level: 86")),
        ):
            item = interpret(lines)
            self.assertIsNotNone(item)
            self.assertEqual(_item(item), item)
            for part in expected:
                self.assertIn(part, item)

    def test_time_lost(self):
        result = interpret([RUBY[0], ("TIME-LOST RUBY", YELLOW), *RUBY[2:]])
        self.assertIn("Rarity: Rare\nBlight Shard\nTime-Lost Ruby", result)

    def test_exclusions(self):
        self.assertIsNone(interpret(RUBY[:3]))
        self.assertIsNone(interpret(BARYA[:1]))
        self.assertIsNone(interpret(RUBY, (350, 950)))
        self.assertIsNone(interpret(RUBY, (600, 290), RUBY))
        self.assertNotIn("RELICS", interpret(RUBY, second=SEAL))
        self.assertNotIn("SOCKET", interpret(RUBY + [("PLACE INTO A SOCKET", WHITE)]))

    def test_debounce_focus_and_retry(self):
        rect = [-1890, 25, 1800, 1000]
        active = (42, rect, [.25, .7])
        pt = [450, 700]
        reader = ocr.HoverReader()
        with (patch.object(ocr.windows, "foreground", return_value=active) as focus,
              patch.object(ocr.windows, "capture", return_value=np.zeros((1000, 1800, 3), np.uint8)) as grab,
              patch.object(ocr, "_read", side_effect=[None, "example"]),
              patch.object(ocr.time, "monotonic", side_effect=[1, 1.1, 1.25, 1.4, 1.86, 4, 5, 6, 7, 8])):
            for _ in range(4):
                self.assertIsNone(reader.poll(rect, pt))
            self.assertEqual(grab.call_count, 1)
            self.assertEqual(reader.poll(rect, pt), "example")
            self.assertIsNone(reader.poll(rect, [453, 700]))
            focus.return_value = None
            reader.poll(rect, [550, 700])
            reader.poll(rect, [550, 700])
            focus.return_value = active
            reader.poll(rect, [550, 700])
            reader.poll(rect, [550, 700])
            self.assertEqual(grab.call_count, 2)
        reader.close()

    @unittest.skipUnless(LIVE_OCR and os.name == "nt", "Passe --windows para testar o OCR em inglês")
    def test_windows(self):
        from PIL import Image, ImageDraw, ImageFont

        font_path = Path(__file__).resolve().parents[2] / "art/ui/fontin-smallcaps.ttf"
        reader = ocr.HoverReader()
        self.addCleanup(reader.close)
        for lines in (RUBY, SEAL, BARYA):
            frame = Image.fromarray(np.random.default_rng(5).integers(0, 165, (1080, 1920, 3), np.uint8))
            draw = ImageDraw.Draw(frame)
            draw.rectangle((210, 244, 850, 478), fill="#030303")
            for i, (text, bgr) in enumerate(lines):
                font = ImageFont.truetype(str(font_path), 23 if i == 0 else 20)
                draw.text((530, 260 + 24 * i), text.title(), anchor="mt", fill=bgr[::-1], font=font)
            got = ocr._read(np.array(frame)[:, :, ::-1].copy(), [550, 510], reader.reader)
            self.assertIsNotNone(got)
            self.assertEqual(got.upper(), interpret(lines).upper())


if __name__ == "__main__":
    unittest.main()
