"""Só a geometria da aba aberta. Não armazena a imagem nem o texto dos itens."""
import time

import cv2
import numpy as np

from .stash_catalog_grid import detect_grid
from .stash_catalog_shape import footprint


def _sample(frame, grid):
    x, y, sx, sy, n = grid
    patch = frame[round(y):round(y + n * sy), round(x):round(x + n * sx)]
    # Poucas amostras por célula. O centro de um item tolera melhor a
    # iluminação do cursor e as linhas de um pixel que os seus cantos.
    return cv2.resize(patch, (48, 48), interpolation=cv2.INTER_AREA).astype(np.int16)


def _different(old, current):
    # Uma descrição cobre parte do baú. Só trocar quando a diferença se
    # espalhar pelos quatro quadrantes, sem descartar o catálogo.
    changed = (np.abs(old - current).max(axis=2) > 18)
    quadrants = changed.reshape(2, 24, 2, 24).mean(axis=(1, 3))
    return changed.mean() > .44 and quadrants.min() > .20


class Board:
    def __init__(self):
        self.grid = self.sample = None
        self.updated = 0
        self.floor = 0
        self.last = 0
        self.marks = {}
        self.candidate = None

    def observe(self, frame, items):
        grid = detect_grid(frame)
        if grid is None:
            self.updated = 0
            return
        stamp = _sample(frame, grid)
        if self.grid and (self.grid[4] != grid[4] or _different(self.sample, stamp)):
            self.updated = 0
            if self.candidate is None or _different(self.candidate, stamp):
                self.candidate = stamp
                return
            self.floor = self.last
            self.marks.clear()
            self.grid = None
        self.candidate = None
        # Freeze the lines while the pointer and description move.
        if not self.grid or any(abs(a-b) > t for a,b,t in zip(grid,self.grid,(2,2,.16,.16,0))):
            self.grid = list(map(float,grid[:4])) + [int(grid[4])]
            self.sample = stamp
        self.updated = time.monotonic()
        if items and self.last < items[-1]["id"]:
            valid = set()
            for event in items:
                i = event["id"]
                valid.add(i)
                if i <= max(self.floor,self.last):
                    continue
                x,y = event["x"],event["y"]
                if x is None or y is None:
                    continue
                cell = footprint(frame, self.grid, (x,y), event["text"])
                if cell:
                    self.marks[i] = [i, *map(int,cell)]
            self.last = items[-1]["id"]
            self.marks = {i:m for i,m in self.marks.items() if i in valid}

    def snapshot(self):
        if not self.grid or not self.updated or time.monotonic() - self.updated > 2.2:
            return None
        return dict(grid=self.grid, marks=list(self.marks.values()), floor=self.floor)
