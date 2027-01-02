"""Grade calculada com imagens sintéticas. Não captura o jogo ou a área de trabalho."""

import unittest

import numpy as np

if __package__:
    from .stash_catalog_grid import detect_grid
else:
    from stash_catalog_grid import detect_grid


def board(n, height, shift=(0, 0), scale=1., horizontal=True):
    img = np.random.default_rng(71).integers(0, 170, (height, int(height * 1.79), 3), np.uint8)
    size = round(798 * height / 1369 * scale)
    left = round(22 * height / 1369) + shift[0]
    top = round(160 * height / 1369) + shift[1]
    region = img[top:top + size, left:left + size]
    region[:] = (29, 2, 2)
    for i in range(1, n):
        p = round(size * i / n)
        region[:, p:p + 1] = (32, 21, 27)
        if horizontal:
            region[p:p + 1, :] = (19, 33, 41)
    return img, (left, top, size)


class GridCheck(unittest.TestCase):
    def verify(self, img, bounds, n):
        grid = detect_grid(img)
        self.assertIsNotNone(grid)
        x, y, dx, dy, count = grid
        left, top, size = bounds
        self.assertEqual(count, n)
        for i in range(n + 1):
            self.assertAlmostEqual(x + dx * i, left + size * i / n, delta=1.2)
            self.assertAlmostEqual(y + dy * i, top + size * i / n, delta=1.2)

    def test_sizes(self):
        for h in (720, 1080, 1369, 2160):
            for n in (24, 12):
                with self.subTest(height=h, slots=n):
                    self.verify(*board(n, h), n)

    def test_partial_description(self):
        for n in (24, 12):
            img, bounds = board(n, 1369, shift=(8, -9), scale=.96)
            img[360:780, 180:680] = (5, 5, 5)
            self.verify(img, bounds, n)

    def test_square_crop(self):
        img, _ = board(24, 1369)
        self.verify(img[150:972, 17:831], (5, 10, 798), 24)

    def test_no_grid(self):
        rng = np.random.default_rng(31)
        for top in (1, 55, 85, 255):
            self.assertIsNone(detect_grid(rng.integers(0, top, (1080, 1920, 3), np.uint8)))
        self.assertIsNone(detect_grid(board(24, 1080, horizontal=False)[0]))
        self.assertIsNone(detect_grid(board(8, 1080)[0]))
        self.assertIsNone(detect_grid(None))
        self.assertIsNone(detect_grid(np.zeros((80, 80, 3), np.uint8)))


if __name__ == "__main__":
    unittest.main()
