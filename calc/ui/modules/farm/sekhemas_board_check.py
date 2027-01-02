"""Offline regression tests for the gold paths on the Sekhemas map."""

import os
from pathlib import Path
import unittest

import cv2
import numpy as np

from .sekhemas_read import board, read_map


def _map(purple=False):
    # Off-centre parchment with a top row above 20% of the cropped image.
    im = np.full((1298, 2133, 3), (51, 73, 101), np.uint8)
    gold, violet = (60, 185, 230), (190, 62, 141)
    columns = [(0, 2, -2), (-3, -1, 1, 3), (-5, -3, -1, 1, 3, 5),
               (-2, 0, 2), (-2, 0, 2), (-5, -3, -1, 1, 3, 5)]

    def centre(col, row):
        return round(489 + 145.8 * col), round(534 + 57.1 * row)

    for row in (-5, -3):
        cv2.line(im, centre(1, -3), centre(2, row), gold, 7)
        cv2.line(im, centre(2, row), centre(3, -2), (23, 59, 73), 7)
    cv2.line(im, centre(3, -2), centre(4, -2), (23, 59, 73), 7)
    cv2.line(im, centre(3, -2), centre(4, 0), (23, 59, 73), 7)
    cv2.line(im, centre(4, -2), centre(5, -3), (23, 31, 77), 7)
    for col, rows in enumerate(columns):
        for row in rows:
            point = centre(col, row)
            colour = (92, 92, 92)
            if (col, row) == (1, -3):
                colour = gold  # Current location
            elif col == 2 and row in (-5, -3):
                colour = violet if purple else gold
            elif (col, row) in ((3, -2), (4, -2), (5, -3)):
                colour = violet  # Future room
            cv2.circle(im, point, 46, (15, 15, 16), -1, cv2.LINE_AA)
            cv2.circle(im, point, 43, (54, 52, 49), 2, cv2.LINE_AA)
            cv2.circle(im, point, 46, colour, 3, cv2.LINE_AA)
    return im


def _fresh_floor(first=True, last_gold=False):
    im = np.full((1080, 1920, 3), (51, 73, 101), np.uint8)
    for row in (-1, 0, 1):
        y = round(486 + 113 * row)
        cv2.line(im, (566, y), (854, y), (23, 59, 73), 7)
        for col in range(6):
            point = (566 + 144 * col, y)
            colour = (92, 92, 92)
            if col in ((0, 1, 2) if first else (4, 5)):
                colour = (190, 62, 141)
            if last_gold and col == 5 and row == 0:
                colour = (60, 185, 230)
            cv2.circle(im, point, 46, (15, 15, 16), -1, cv2.LINE_AA)
            cv2.circle(im, point, 46, colour, 3, cv2.LINE_AA)
    return im


def _extra_entrance(advanced=False, offset=False):
    # Second floor with an additional column at x=298 in the 540p analysis.
    im = np.full((1080, 2020, 3), (51, 73, 101), np.uint8)
    centers = [596] + [round(721 + 115.3*col) for col in range(6)]
    for row, y in enumerate((360, 450, 540)):
        start = (372, 484, 600)[row] if offset else y
        cv2.line(im, (centers[0], start), (centers[1], y), (23, 59, 73), 6)
        cv2.line(im, (centers[1], y), (centers[2], y), (23, 59, 73), 6)
        for col, x in enumerate(centers):
            colour = (190, 62, 141) if col == 0 else (92, 92, 92)
            if advanced and col <= 1 and y == 450:
                colour = (60, 185, 230)
            point = (x, start if col == 0 else y)
            cv2.circle(im, point, 36, (15, 15, 16), -1, cv2.LINE_AA)
            cv2.circle(im, point, 36, colour, 3, cv2.LINE_AA)
            if col in (1, 2):
                cv2.circle(im, (x, y), 7, (104, 120, 144), -1, cv2.LINE_AA)
    return im


class BoardCheck(unittest.TestCase):
    def assert_choices(self, im, expected, scale=1):
        grid = board(im)
        self.assertIsNotNone(grid)
        self.assertEqual(grid["column"], 2 if expected else None)
        self.assertEqual(len(grid["nodes"]), len(expected))
        h, w = im.shape[:2]
        for (x, y), target in zip(grid["nodes"], expected):
            self.assertAlmostEqual(x*w/scale, 781, delta=5)
            self.assertAlmostEqual(y*h/scale, target, delta=5)

    def test_two_choices_above_middle_and_future_affliction(self):
        for purple in (False, True):
            self.assert_choices(_map(purple), [249, 363])

    def test_new_floor_without_gold_entrance(self):
        grid = board(_fresh_floor())
        self.assertEqual(grid["column"], 0)
        self.assertIsNone(grid["origin"])
        self.assertEqual(len(grid["nodes"]), 3)
        for (x, y), expected in zip(grid["nodes"], (.345, .449, .555)):
            self.assertAlmostEqual(x, .295, delta=.003)
            self.assertAlmostEqual(y, expected, delta=.003)
        self.assertEqual(len(grid["future"]), 6)
        self.assertEqual(len(grid["edges"]), 6)

    def test_no_restart_at_end_of_floor(self):
        for im in (_fresh_floor(first=False), _fresh_floor(last_gold=True)):
            grid = board(im)
            self.assertIsNone(grid["column"])
            self.assertEqual(grid["nodes"], [])

    def test_extra_violet_entrance_before_six_columns(self):
        grid = board(_extra_entrance())
        self.assertEqual(grid["column"], -1)
        self.assertIsNone(grid["origin"])
        self.assertEqual(len(grid["nodes"]), 3)
        for (x, y), target in zip(grid["nodes"], (180, 225, 270)):
            self.assertAlmostEqual(x*1010, 298, delta=2)
            self.assertAlmostEqual(y*540, target, delta=2)
        self.assertEqual(len(grid["future"]), 6)
        self.assertEqual(len(grid["edges"]), 6)
        advanced = board(_extra_entrance(advanced=True))
        self.assertEqual(advanced["column"], 0)
        self.assertAlmostEqual(advanced["origin"][0]*1010, 298, delta=2)
        self.assertAlmostEqual(advanced["nodes"][0][0]*1010, 360, delta=2)

    def test_entrance_uses_independent_spacing(self):
        im = _extra_entrance(offset=True)
        grid = board(im)
        self.assertEqual(grid["column"], -1)
        self.assertEqual(len(grid["nodes"]), 3)
        for (x, y), target in zip(grid["nodes"], (.345, .448, .556)):
            self.assertAlmostEqual(x, .295, delta=.004)
            self.assertAlmostEqual(y, target, delta=.004)
        self.assertEqual(len(grid["edges"]), 6)

    def test_completed_extra_entrance_when_parchment_moves(self):
        for shift in (0, -333):
            im = np.roll(_extra_entrance(advanced=True, offset=True), shift, axis=1)
            grid = board(im)
            self.assertAlmostEqual(grid["center"], .5 + shift/2020, delta=.003)
            self.assertEqual(grid["column"], 0)
            self.assertAlmostEqual(grid["origin"][0], .2952 + shift/2020, delta=.003)
            self.assertAlmostEqual(grid["origin"][1], 484/1080, delta=.004)
            self.assertTrue(grid.get("survey"))
            self.assertEqual(len(grid["nodes"]), 1)
            self.assertAlmostEqual(grid["nodes"][0][0], .3572 + shift/2020, delta=.003)
            self.assertAlmostEqual(grid["nodes"][0][1], .4156, delta=.003)

    def test_no_revisit_on_completed_tooltip(self):
        im = _extra_entrance(advanced=True, offset=True)
        grid = board(im)
        def ocr(image):
            h, w = image.shape[:2]
            if w < 1500:
                return []
            x = round(grid["origin"][0]*w)
            return [("Chalice Trial",x-100,round(.33*h),200,20),
                    ("Awards Bronze Key",x-120,round(.39*h),240,20)]
        result = read_map(im, ocr, grid)
        self.assertTrue(result["cards"])
        self.assertFalse(result["options"])
        self.assertFalse(result["preview"])
        self.assertFalse(result["survey"])

    def test_partial_entrance_arc_needs_two_other_anchors(self):
        for covered in (372, 484, 600):
            im = _extra_entrance(offset=True)
            im[covered-45:covered+45, 550:601] = 0
            grid = board(im)
            self.assertEqual(grid["column"], -1)
            self.assertEqual(len(grid["nodes"]), 3)
            for (x, y), target in zip(grid["nodes"], (.345, .448, .556)):
                self.assertAlmostEqual(y, target, delta=.007)
        im[325:420, 550:601] = 0
        self.assertIsNone(board(im)["column"])

    @unittest.skipUnless(os.getenv("SEKHEMAS_TEST_IMAGES"), "optional full map screenshot")
    def test_violet_entrance_without_visible_links(self):
        im = cv2.imread(str(Path(os.environ["SEKHEMAS_TEST_IMAGES"]) / "trial-map.png"))
        self.assertIsNotNone(im)
        im[:, :round(im.shape[1]*.324)] = 12  # Cover the entrance and all incoming stripes.
        grid = board(im)
        self.assertEqual(grid["column"], 0)
        self.assertEqual(len(grid["nodes"]), 3)
        self.assertEqual(len(grid["future"]), 3)

    def test_gold_rim_survives_hidden_line(self):
        im = _map()
        im[336:380, 689:730] = 12
        self.assert_choices(im, [249, 363])

    def test_follow_visible_links_only(self):
        grid = board(_map())
        # Both branches merge. The next fork has one blank node. The last
        # violet room is connected by a red path, so it is not reachable.
        first, second = grid["future"]
        self.assertEqual(grid["edges"], [[p, first] for p in grid["nodes"]] + [[first, second]])
        self.assertLess(grid["nodes"][0][0], first[0])
        self.assertLess(first[0], second[0])

    def test_tooltip_stripe_on_blank_disk_is_not_an_icon(self):
        im = _extra_entrance(offset=True)
        # A linked black disk at x=.471, y=.499, beyond the revealed rows.
        x, y = 952, 540
        cv2.line(im, (876, y), (912, y), (23, 59, 73), 6)
        for offset in (0, -4, -11):
            covered = im.copy()
            cv2.line(covered, (x-28, y+offset), (x+28, y+offset), (160, 166, 211), 3)
            grid = board(covered)
            self.assertEqual(len(grid["future"]), 6)
            self.assertEqual(len(grid["edges"]), 6)
        # A slender key in the very same room must still be picked up.
        cv2.line(im, (x-7, y-19), (x+5, y+19), (85, 85, 95), 3)
        grid = board(im)
        self.assertEqual(len(grid["future"]), 7)
        self.assertEqual(grid["edges"][-1], grid["future"][-2:])

    def test_card_text_over_disk_does_not_create_a_route(self):
        im = _extra_entrance(offset=True)
        cv2.line(im, (876, 540), (912, 540), (23, 59, 73), 6)
        cv2.circle(im, (952, 540), 12, (35, 45, 101), -1)
        grid = board(im)
        self.assertEqual(len(grid["future"]), 7)

        def ocr(image):
            h, w = image.shape[:2]
            if w < 1500:
                return []
            x = round(.4711*w)
            return [("Chalice Trial", x-100, round(.482*h), 200, 20),
                    ("Awards Bronze Key", x-120, round(.532*h), 240, 20)]

        read = read_map(im, ocr, grid)
        self.assertTrue(read["cards"])
        self.assertEqual(read["future"], grid["future"][:-2])
        self.assertEqual(read["edges"], grid["edges"][:-2])
        clear = read_map(im, lambda _: [], grid)
        self.assertEqual(clear["future"], grid["future"])
        self.assertEqual(clear["edges"], grid["edges"])

    def test_partial_arc_needs_visible_path(self):
        for purple in (False, True):
            im = _map(purple)
            im[186:356, 659:911] = 12  # First room hidden, second rim partly covered
            self.assert_choices(im, [363])
            self.assertFalse(board(im).get("survey"))
            im[186:430, 659:911] = 12  # Only current and future remain
            self.assert_choices(im, [])
            self.assertAlmostEqual(board(im)["center"], .4, delta=.004)

    @unittest.skipUnless(os.getenv("SEKHEMAS_BOARD_IMAGE"), "optional cropped reference map")
    def test_cropped_capture(self):
        im = cv2.imread(str(Path(os.environ["SEKHEMAS_BOARD_IMAGE"])))
        self.assertIsNotNone(im)
        for height in (540, 900, len(im), 2160):
            scale = height / len(im)
            image = cv2.resize(im, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
            self.assert_choices(image, [249, 363], scale)
            grid = board(image)
            self.assertEqual(len(grid["future"]), 1)
            self.assertEqual(grid["edges"], [[p, grid["future"][0]] for p in grid["nodes"]])

    @unittest.skipUnless(os.getenv("SEKHEMAS_ROUTE_IMAGE"), "optional branched reference map")
    def test_branched_capture(self):
        im = cv2.imread(str(Path(os.environ["SEKHEMAS_ROUTE_IMAGE"])))
        self.assertIsNotNone(im)
        grid = board(im)
        top, bottom = grid["nodes"]
        a, b, c, d = grid["future"]
        self.assertEqual(grid["edges"], [[top, a], [top, b], [bottom, b], [bottom, c], [bottom, d]])


if __name__ == "__main__":
    unittest.main()
