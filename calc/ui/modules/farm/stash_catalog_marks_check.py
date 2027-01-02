"""Offline tests for the grid cache and restoring a running scan."""
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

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

    def test_repeat_within_an_outline(self):
        c = api.Catalog()
        c.rect = [0, 0, 2560, 1369]
        c._record(ITEM["text"], "ocr", [22, 165])
        c._remember_board(c.rect, dict(floor=0, grid=GRID, marks=[[1, 0, 0, 2, 1]]))
        c._record(ITEM["text"], "ocr", [87, 186])
        self.assertEqual(c.seq, 1)
        c._record(ITEM["text"], "ocr", [88, 186])
        self.assertEqual(c.seq, 2)
        c._remember_board(c.rect, dict(floor=0, grid=GRID, marks=[[2, 2, 0, 1, 1]]))
        c._record(ITEM["text"], "copy", [88, 186])
        self.assertEqual(c.seq, 3)
        c._remember_board(c.rect, dict(floor=0, grid=GRID, marks=[[3, 2, 0, 1, 1]]))
        c.mark_after = c.seq
        c._record(ITEM["text"], "copy", [88, 186])
        self.assertEqual(c.seq, 4)

    def test_delayed_slots_survive_loss_of_focus_and_tab_change(self):
        c = api.Catalog()
        c.session = "same"
        rect = c.rect = [0, 0, 2560, 1369]
        c._record(ITEM["text"], "ocr", [42, 165])
        self.assertEqual(c.snapshot()["slots"], [])
        first = [1, 0, 24, 0, 0, 1, 1]
        c._remember_board(rect, dict(floor=0, grid=GRID, marks=[[1, 0, 0, 1, 1]]))
        self.assertEqual(c.snapshot(1, "same")["slots"], [first])
        c.rect = None
        c._remember_board(rect, None)
        self.assertIsNone(c.snapshot()["board"])
        c._record(ITEM["text"], "copy", [42, 165])
        c._remember_board(rect, dict(floor=1, grid=GRID, marks=[[2, 0, 0, 1, 1]]))
        second = [2, 1, 24, 0, 0, 1, 1]
        self.assertEqual(c.snapshot(2, "same", 1)["slots"], [second])
        self.assertEqual(c.snapshot(2, "same", 2)["slots"], [])
        self.assertEqual(c.snapshot(2, "old", 2)["slots"], [first, second])
        self.assertEqual(c.snapshot()["floor"], 1)
        for _ in range(575):
            c._record(ITEM["text"], "ocr", [42, 165])
        # A slow frame must not restore a reading evicted by the bounded queue.
        c._remember_board(rect, dict(floor=1, grid=GRID, marks=[[1, 0, 0, 1, 1]]))
        self.assertEqual(c.snapshot()["slots"], [second])

    def resume_frame(self, prior, grid=GRID, text=None):
        c = api.Catalog()
        with patch.object(api, "_Clipboard"), patch.object(api, "_launch") as launch, \
                patch.object(api.threading, "Thread") as thread:
            launch.return_value.poll.return_value = None
            c.start(8790, True, api._resume(prior))
            process, _, restored_through = thread.call_args.kwargs["args"]
        c.rect = [0, 0, 2560, 1369]
        reader = Mock(frame=np.zeros((1369, 2560, 3), np.uint8))
        reader.poll.return_value = text

        def step(*_):
            if reader.poll.called:
                c.process = None

        with patch.object(api, "_hover_reader", return_value=reader), patch.object(api.time, "sleep", step), \
                patch.object(marks, "detect_grid", return_value=grid):
            c._watch_hover(process, lambda: (41, c.rect, (42/2560, 165/1369)), restored_through)
        self.assertTrue(reader.track_board)
        return c

    def test_resume_locations_without_visible_markers(self):
        prior = dict(session="abcd"*6, hover=True, items=[ITEM, dict(ITEM, id=2), dict(ITEM, id=3)],
                     markers=False, markAfter=3, floor=1,
                     slots=[[1, 0, 24, 0, 0, 1, 1], [2, 1, 24, 1, 0, 1, 1]])
        c = self.resume_frame(prior)
        snap = c.snapshot()
        self.assertIsNone(snap["board"])
        self.assertEqual(snap["markAfter"], 3)
        self.assertEqual(snap["slots"], prior["slots"] + [[3, 1, 24, 0, 0, 1, 1]])
        c.markers = True
        self.assertEqual(c.snapshot()["board"]["marks"], [[2, 1, 0, 1, 1], [3, 0, 0, 1, 1]])
        for data in (dict(slots=prior["slots"][::-1]), dict(floor=4), dict(markers=1), dict(markAfter=-1)):
            self.assertRaises(ValueError, api._resume, dict(prior, **data))
        for bad in ([4, 0, 24, 0, 1, 1, 1], [1, 1, 24, 0, 1, 1, 1], [1, 0, 13, 0, 0, 1, 1],
                    [2, 0, 24, 0, 1, 1, 1],
                    [1, 0, 12, 11, 1, 2, 1], [1, 0, 24, 0, True, 2, 1], [1, 0, 24]):
            self.assertRaises(ValueError, api._resume, dict(prior, slots=[bad]))

    def test_resume_changed_grid(self):
        for old, new in [(24, 12), (12, 24)]:
            prior = dict(session="abcd"*6, hover=True, items=[ITEM, dict(ITEM, id=2)],
                         slots=[[1, 0, old, 0, 0, 1, 1]])
            grid = [21.3, 159.8, 798/new, 798/new, new]
            snap = self.resume_frame(prior, grid, ITEM["text"]).snapshot()
            self.assertEqual(snap["floor"], 2)
            self.assertEqual(snap["board"]["marks"], [[3, 0, 0, 1, 1]])
            self.assertEqual(snap["slots"], prior["slots"] + [[3, 2, new, 0, 0, 1, 1]])

    def test_location_cursor(self):
        handler = Mock(command="GET", headers={}, path=api.BASE + "?after=4&session=one&located=3")
        with patch.object(api, "catalog") as c:
            api.handle(handler)
            c.snapshot.assert_called_once_with(4, "one", 3)
            handler.path = api.BASE + "?located=-1"
            api.handle(handler)
            handler.send_error.assert_called_once_with(400)


if __name__ == '__main__':
    unittest.main()
