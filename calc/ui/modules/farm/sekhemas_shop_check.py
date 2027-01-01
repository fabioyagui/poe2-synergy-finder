"""Regressão offline. SEKHEMAS_TEST_IMAGES e SEKHEMAS_CRAFT_GUIDE são opcionais."""

import os
import sys
import unittest
from pathlib import Path

import cv2
import numpy as np

if __package__:
    from .sekhemas_shop import quick_shop, read_shop
else:
    from sekhemas_shop import quick_shop, read_shop


ROOT = Path(__file__).resolve().parents[1]
IMAGES = Path(os.environ.get('SEKHEMAS_TEST_IMAGES', ROOT))
NAMES = ["Assassin's Blade", 'Fountain of Youth', 'Ornate Dagger', 'Crystal Shard',
         'Mirror of Fortune', "Balbala's Gift", 'Orbala Statuette', 'Upward Path']


def _panel(slots=(0, 1)):
    frame = np.zeros((1125, 2000, 3), np.uint8)
    for x, y in [(936, 129)] + [(942, 218 + i * 129) for i in slots]:
        cv2.ellipse(frame, (x, y), (9, 7), 0, 0, 360, (240, 180, 70), -1)
    return frame


def _ocr(*rows):
    def run(sheet):
        if sheet.shape[1] < 600:
            return []  # O recorte de dígitos também está ilegível.
        lines = []
        for i, (text, number) in enumerate(rows):
            y = i * 60 + 15
            lines.extend([(text, 490, y, 300, 28), (number, 960, y, 60, 28)])
        return lines[::-1]
    return run


class ShopCheck(unittest.TestCase):
    def test_needs_cups_and_header(self):
        frame = _panel(())
        self.assertFalse(quick_shop(frame))
        self.assertIsNone(read_shop(frame, self.fail, NAMES))
        self.assertIsNone(read_shop(_panel(), _ocr(('Inventory', '586')), NAMES))

    def test_amount_balance_and_canonical_name(self):
        ocr = _ocr(('MERCHANT', '0'), ('Restore 801 Honour', '102'),
                   ('Boon: Assassin’s Blade', '181'))
        shop = read_shop(_panel(), ocr, NAMES)
        self.assertFalse(shop['partial'])
        self.assertEqual(shop['water'], 0)
        first, second = shop['stock']
        self.assertEqual((first['name'], first['amount'], first['price']), ('Restore Honour', 801, 102))
        self.assertEqual((second['name'], second['price']), (NAMES[0], 181))
        self.assertLess(first['pos'][1], second['pos'][1])

    def test_unknown_title_and_numbers(self):
        ocr = _ocr(('MERCHANT', '6B'), ('Boon: Imaginary Thing', '30'),
                   ('Boon: Crystal Shard', 'SS'))
        shop = read_shop(_panel(), ocr, NAMES)
        self.assertTrue(shop['partial'])
        self.assertIsNone(shop['water'])
        self.assertEqual([(o['name'], o['price']) for o in shop['stock']], [('Crystal Shard', None)])

    def test_thousands(self):
        for number in ('1,207', '1.207', '1, 207', '1207', '1 207'):
            with self.subTest(number=number):
                ocr = _ocr(('MERCHANT', number), ('Restore 1,200 Honour', '1,000'))
                shop = read_shop(_panel((0,)), ocr, NAMES)
                self.assertFalse(shop['partial'])
                self.assertEqual(shop['water'], 1207)
                self.assertEqual(shop['stock'][0]['price'], 1000)
                self.assertEqual(shop['stock'][0]['amount'], 1200)

    def test_malformed_number(self):
        for text in ('1,20', '1.2.07', '1,20?', '1207.000', '-300'):
            with self.subTest(text=text):
                ocr = _ocr(('MERCHANT', text), ('Restore 100 Honour', text))
                shop = read_shop(_panel((0,)), ocr, NAMES)
                self.assertTrue(shop['partial'])
                self.assertIsNone(shop['water'])
                self.assertIsNone(shop['stock'][0]['price'])

    def test_ambiguous_name(self):
        ocr = _ocr(('MERCHANT', '70'), ('Boon: Crystal Shard', '55'))
        shop = read_shop(_panel((0,)), ocr, ['Crystal Shards', 'Crystal Shart'])
        self.assertEqual(shop['stock'], [])
        self.assertTrue(shop['partial'])

    def test_missing_middle_price_icon(self):
        ocr = _ocr(('MERCHANT', '1987'), ('Boon: Ornate Dagger', '45'), ('Relic: Incense Relic', '400'))
        shop = read_shop(_panel((0, 2)), ocr, NAMES)
        self.assertTrue(shop['partial'])
        self.assertAlmostEqual(shop['stock'][1]['pos'][1], .43, delta=.01)

    def test_non_merchant_screens(self):
        files = ('boss.jpg', 'map.jpg', 'map2.png', 'trial-map.png',
                 'room-tooltip.png', 'boons.png', 'afflictions.png')
        captures = [IMAGES / f for f in files if (IMAGES / f).is_file()]
        if not captures:
            self.skipTest('Sem capturas do mapa')
        for path in captures:
            with self.subTest(image=path.name):
                frame = cv2.imread(str(path))
                self.assertIsNotNone(frame)
                self.assertFalse(quick_shop(frame))
                self.assertIsNone(read_shop(frame, self.fail, NAMES))

    @unittest.skipUnless(os.name == 'nt' and (IMAGES / 'shop.jpg').is_file(),
                         'Requer o OCR do Windows e a captura shop.jpg')
    def test_windows_ocr(self):
        self._check_windows('shop.jpg', 613, 232, [
            ('Restore Honour', 88), ("Assassin's Blade", 140), ('Fountain of Youth', 158),
            ('Ornate Dagger', 158), ('Incense Relic', 220)])

    @unittest.skipUnless(os.name == 'nt' and (IMAGES / 'merchant.png').is_file(),
                         'Requer o OCR do Windows e a captura merchant.png')
    def test_windows_merchant(self):
        self._check_windows('merchant.png', 1207, 289, [
            ('Restore Honour', 200), ('Mirror of Fortune', 280), ("Balbala's Gift", 320),
            ('Orbala Statuette', 280), ('Upward Path', 360)])

    def _check_windows(self, filename, water, amount, expected):
        guide = Path(os.environ.get('SEKHEMAS_CRAFT_GUIDE', ROOT / 'craft' / 'guide'))
        if (guide / 'text.py').is_file():
            sys.path.insert(0, str(guide))
            try:
                from text import lines
            finally:
                sys.path.pop(0)

            def ocr(img):
                return lines(img, 'color')
        elif __package__:
            from .sekhemas_windows import ocr
        else:
            from sekhemas_windows import ocr

        source = cv2.imread(str(IMAGES / filename))
        self.assertIsNotNone(source)
        for width, height in ((960, 540), (1280, 720), (1280, 800), (1366, 768), (1600, 900),
                              (1920, 1080), (2000, 1125), (2560, 1440), (3840, 2160)):
            with self.subTest(width=width, height=height):
                frame = cv2.resize(source, (width, height), interpolation=cv2.INTER_AREA)
                if height == 720:
                    frame = cv2.imdecode(cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 82])[1], 1)
                self.assertTrue(quick_shop(frame))
                shop = read_shop(frame, ocr, NAMES)
                self.assertIsNotNone(shop)
                self.assertFalse(shop['partial'])
                self.assertEqual(shop['water'], water)
                self.assertEqual(shop['stock'][0]['amount'], amount)
                self.assertEqual([(o['name'], o['price']) for o in shop['stock']], expected)
                for i, offer in enumerate(shop['stock']):
                    x, y = offer['pos']
                    self.assertAlmostEqual(x, .42, delta=.02)
                    self.assertAlmostEqual(y, .20 + .1143 * i, delta=.01)


if __name__ == '__main__':
    unittest.main()
