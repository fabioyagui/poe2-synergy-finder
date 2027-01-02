"""Offline tests for the grid cache and restoring a running scan."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from modules.farm import stash_catalog as api, stash_catalog_marks as marks

GRID = [21.3, 159.8, 33.27, 33.28, 24]
ITEM = dict(id=1, text="Rarity: Magic\nRuby of Speed\n--------\n4% increased Attack Speed", source="ocr", x=42, y=165)


class Tracking(unittest.TestCase):
    def test_reference(self):
        b = marks.Board()
        frame = np.zeros((1369, 2560, 3), np.uint8)
        with patch.object(marks, 'detect_grid', return_value=GRID) as detect:
            events = [ITEM, dict(ITEM,id=2,x=850)]
            b.observe(frame,events)
            self.assertEqual(b.snapshot()['marks'],[[1,0,0,1,1]])
            frame[300:700,80:580] = 85
            detect.return_value = [22.2,160.4,33.26,33.27,24]
            b.observe(frame,events)
            self.assertEqual(b.snapshot()['grid'],GRID)
            detect.return_value = None
            b.observe(frame,events)
            self.assertIsNone(b.snapshot())
            detect.return_value = GRID
            b.observe(frame,events)
            self.assertEqual(b.snapshot()['floor'],0)
            frame[:] = 220
            b.observe(frame,events)
            self.assertIsNone(b.snapshot())
            b.observe(frame,events+[dict(ITEM,id=3)])
            self.assertEqual(b.snapshot()['marks'],[[3,0,0,1,1]])
            b.updated -= 5
            self.assertIsNone(b.snapshot())

    def test_resume(self):
        prior = dict(session='abc123'*4, items=[ITEM], hover=True)
        c = api.Catalog()
        with patch.object(api, '_Clipboard'), patch.object(api, '_launch'), patch.object(api.threading, 'Thread'):
            c.start(8790, True, api._resume(prior))
            self.assertEqual(c.snapshot()['session'],prior['session'])
            self.assertEqual(c.snapshot()['items'],[ITEM])
            self.assertRaises(ValueError,c.start,8790,True,api._resume(prior))
            c._record(ITEM['text'],'copy',[44,167])
            self.assertEqual(c.snapshot(1)['items'][0]['id'],2)
        for items in ([], [ITEM, ITEM], [dict(ITEM,x=-1)], [dict(ITEM,text='random')]):
            self.assertRaises(ValueError,api._resume,dict(prior,items=items))


if __name__ == '__main__':
    unittest.main()
