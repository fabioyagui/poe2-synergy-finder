"""From calc/ui run python -B -m unittest modules.farm.sekhemas_hud_check."""
import unittest

import numpy as np

from .sekhemas_hud import _floor_name, _honour, read_hud


class TrialHUD(unittest.TestCase):
    def setUp(self):
        self.im = np.zeros((900, 1600, 3), np.uint8)

    def test_confirmed_honour_only(self):
        self.assertEqual(_honour(['honour:19,402/19.402']), dict(current=19402, maximum=19402))
        self.assertEqual(_honour(['honour:0/720']), dict(current=0, maximum=720))
        for text in ('honour:1,23/2,300', 'honour:21/20', 'honour:0/0', 'honour:1/2/3',
                     'honour:30%', 'life:200/300', '18,764/19,402', 'restore289honour'):
            self.assertEqual(_honour([text]), {}, text)
        self.assertEqual(_honour(['honour:2/5', 'honour:3/5']), {})
        self.assertEqual(_honour(['honour:', '2/5']), {})
        self.assertEqual(_honour(['honour:', '2/5'], same_strip=True), dict(current=2, maximum=5))

    def test_combat(self):
        self.im[783:794, 697:708] = (205, 166, 72)
        for x in (799, 848, 898):
            self.im[789:798, x-3:x+3] = 180
        # The OCR engine may split the label and the numbers on one baseline.
        replies = iter([
            [('25,205/29,102', 311, 40, 240, 40), ('Honour:', 126, 40, 147, 40)],
            [('O43', 40, 35, 90, 38)],
            [('168(+35)', 40, 35, 108, 38)]
        ])
        result = read_hud(self.im, lambda _: next(replies))
        self.assertEqual(result, dict(current=25205, maximum=29102, bronze=0, silver=4, gold=3, water=168))

    def test_label_only_retries_with_space_around_the_slash(self):
        self.im[783:794, 697:708] = (205, 166, 72)
        self.im[746:758, 822:825] = 230
        for x in (799, 848, 898):
            self.im[789:798, x-3:x+3] = 180
        replies = iter([
            [('Honour:', 120, 30, 160, 35)],
            [('Honour:', 112, 40, 152, 30), ('2,341 / 3,670', 310, 38, 270, 47)],
            [('ooo', 42, 30, 88, 36)],
            [('192(+7)', 43, 42, 125, 38)]
        ])
        self.assertEqual(read_hud(self.im, lambda _: next(replies)),
                         dict(current=2341, maximum=3670, water=192, bronze=0, silver=0, gold=0))

    def test_unreadable_fraction_does_not_erase_other_counters(self):
        self.im[783:794, 697:708] = (205, 166, 72)
        replies = iter([[('Honour:', 120, 30, 160, 35)], [], [('308(+4)', 40, 30, 99, 39)]])
        self.assertEqual(read_hud(self.im, lambda _: next(replies)), dict(water=308))

    def test_map_counters_and_floor(self):
        self.im[98:118, 725:875] = (122, 220, 245)
        self.im[705:716, 955:966] = (205, 166, 72)
        for x in (1057, 1106, 1156):
            self.im[711:719, x-3:x+3] = 160
        for i, name in enumerate(('Strength', 'Will', 'Cunning', 'Time'), 1):
            labels = iter(['Test of ' + name, '000', '219', 'Life: 1/1'])
            result = read_hud(self.im, lambda _: [(next(labels), 60, 30, 90, 38)], {'step': 96/900})
            self.assertEqual(result, dict(floor=i, bronze=0, silver=0, gold=0, water=219))

    def test_shifted_parchment_and_partially_read_titles(self):
        for center in (.5, .335):
            x = round(center*1600)
            self.im.fill(0)
            self.im[98:118, x-75:x+75] = (122, 220, 245)
            self.im[705:716, x+155:x+166] = (205, 166, 72)
            for i in (257, 306, 356):
                self.im[711:719, x+i-3:x+i+3] = 160
            for title, floor in (('TEST OF CUNN•', 3), ('TEST OF TlME', 4)):
                labels = iter([title, '020', '128', 'Life: 1/1'])
                result = read_hud(self.im, lambda _: [(next(labels), 60, 30, 90, 38)],
                                  dict(step=.10648, center=center))
                self.assertEqual(result, dict(floor=floor, bronze=0, silver=2, gold=0, water=128))

    def test_floor_conflicts_and_tight_fallback(self):
        self.assertIsNone(_floor_name(['testofcunning', 'testoftime']))
        self.assertIsNone(_floor_name(['timeleft', 'willrestorehonour']))
        self.im[98:118, 725:875] = (122, 220, 245)
        labels = iter(['TEST OF', 'TEST OF CUNNING'])
        result = read_hud(self.im, lambda _: [(next(labels), 60, 30, 90, 38)], dict(step=.10648))
        self.assertEqual(result, dict(floor=3))

    def test_no_shop_price_or_previous_honour(self):
        self.im[750:765, 770:830] = 180
        def labels(text):
            return lambda pic: [(text, pic.shape[1]//2 - 80, 43, 160, 22)]
        self.assertEqual(read_hud(self.im, labels('Honour: 1,020 / 2,005')), dict(current=1020, maximum=2005))
        self.assertEqual(read_hud(self.im, labels('Honour Resistance: 75%')), dict(resistance=75))
        for text in ('Restore 289 Honour', '1,207', 'Life 1/1', 'Shield 9,800/11,700', 'Honour: 99%'):
            self.assertEqual(read_hud(self.im, labels(text), kind='shop'), {})

    def test_blank_and_tiny(self):
        for im in (None, self.im, self.im[:80], self.im[:, :, 1]):
            self.assertEqual(read_hud(im, lambda _: self.fail('unexpected OCR')), {})


if __name__ == '__main__':
    unittest.main()
