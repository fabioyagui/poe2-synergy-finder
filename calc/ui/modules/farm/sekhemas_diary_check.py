"""Offline regression checks for the local trial diary. No persistent user files."""
import tempfile
import unittest
from pathlib import Path

from .sekhemas_diary import Diary


class DiaryCheck(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "private" / "history.db"
        self.diary = Diary(self.path)

    def record(self, kind, client=48221737, floor=2, view=None, state=None, **reading):
        hud = dict(current=1400, maximum=2100)
        if floor is not None:
            hud["floor"] = floor
        self.diary.record(client, dict(kind=kind, hud=hud, **reading), state or dict(floor=1),
                          dict(hud=hud, id="private-trial", screen=b"screen"), view or {})

    def events(self):
        return self.diary.list_runs()[0]["events"]

    def test_source_filter_storage_and_reopen(self):
        self.assertEqual(self.diary.list_runs(), [])
        for source in ("image", "manual"):
            self.record("altar", source=source)
            self.record("altar", view=dict(source=source))
        self.record("altar", client=None)
        self.record("altar", client=0)
        self.record("rooms", manual=True, options=[dict(room="Ritual Trial")])
        self.assertFalse(self.path.exists())
        offer = dict(name="Hare Foot", index=0, price=80, id="character", image=b"png")
        self.record("shop", water=0, view=dict(stock=[offer], buy=[], hwnd=48221737),
                    account="private-account", screenshot=b"pixels")
        offer["name"] = "Edited later"
        run = Diary(self.path).list_runs()[0]
        self.assertEqual(run["events"][0]["stock"][0]["name"], "Hare Foot")
        self.assertEqual(run["events"][0]["water"], 0)
        self.assertEqual(run["events"][0]["honour"], 1400)
        for secret in (b"48221737", b"private-account", b"private-trial", b"character", b"pixels", b"screen"):
            self.assertNotIn(secret, self.path.read_bytes())

    def test_resume_restores_only_text_and_matching_run(self):
        room = dict(index=0, room="Ritual Trial", reward="Merchant", pos=[.32,.43])
        self.record("rooms", column=0, center=.5, water=343, view=dict(rooms=[room], confirmed=0))
        diary = Diary(self.path)
        hud = dict(current=1400, maximum=2100, water=343)
        for key in hud:
            self.assertIsNone(diary.resume_map(50, {**hud, key:1}))
        board = diary.resume_map(50, hud)
        self.assertEqual(board["lastPlan"][0]["room"], room["room"])
        self.assertFalse(board["nodes"])
        self.assertIsNone(diary.resume_map(51, hud))
        diary.record(50, dict(kind="hud",hud=dict(hud,floor=3)), {}, {}, {})
        self.assertEqual(len(diary.list_runs()),1)

    def test_resume_water_is_for_matching_only(self):
        room = dict(index=0, room="Hourglass Trial", reward="Merchant", pos=[.32,.43])
        self.record("rooms", column=1, center=.5, water=302, view=dict(rooms=[room], confirmed=0))
        diary = Diary(self.path)
        hud = dict(current=1400, maximum=2100)
        self.assertIsNone(diary.resume_map(50, hud))
        self.assertIsNone(diary.resume_map(50, hud, 300))
        self.assertIsNone(diary.resume_map(50, dict(hud, water=0), 302))
        self.assertIsNone(diary.resume_map(50, dict(hud, floor=3), 302))
        self.assertIsNone(diary.resume_map(50, dict(hud, current=1399), 302))
        board = diary.resume_map(50, hud, 302)
        self.assertEqual(board["lastPlan"][0]["room"], room["room"])
        self.assertNotIn("water", hud)
        self.assertNotIn("water", board)

    def test_resume_incomplete_map_keeps_only_session_on_strict_match(self):
        self.record("rooms", column=2, floor=4, water=413, options=[dict(room="Gauntlet Trial")])
        hud = dict(current=1400, maximum=2100)
        diary = Diary(self.path)
        self.assertIsNone(diary.resume_map(10, hud, 413))
        diary.record(10, dict(kind="rooms", column=3, hud=hud), dict(floor=1), {}, {})
        run, = diary.list_runs()
        self.assertEqual([e["floor"] for e in run["events"]], [4, 4])
        self.assertTrue(all(e["confirmed"] is None and e["chosen"] is None and not e["route"]
                            for e in run["events"]))
        # A missing water value on both sides is never evidence of a match.
        another = Diary(self.path)
        self.assertIsNone(another.resume_map(10, hud))
        another.record(10, dict(kind="rooms", column=4), dict(floor=1), {}, {})
        self.assertEqual(len(another.list_runs()), 2)

    def test_incomplete_map_mismatch_never_resumes_diary(self):
        self.record("rooms", column=1, floor=4, water=0)
        hud = dict(current=1400, maximum=2100, water=0, floor=4)
        for key in hud:
            diary = Diary(self.path)
            self.assertIsNone(diary.resume_map(10, dict(hud, **{key:1})))
            self.assertFalse(diary._sessions)
        self.assertIsNone(diary.resume_map(10, hud))
        self.assertEqual(diary._sessions[10][-1], 4)

    def test_repeat_hud_floor_and_altar(self):
        self.record("hud", floor=None)
        self.assertEqual(self.diary.list_runs(), [])
        for _ in range(5):
            self.record("altar")
        for floor in (1, 1, 2, 2, None, None, 3):
            self.record("hud", floor=floor)
        self.assertEqual([e["floor"] for e in self.events()], [None, 1, 2, 3])
        self.record("hud", floor=1)
        self.assertEqual(len(self.diary.list_runs()), 2)
        self.assertEqual(len(self.events()), 1)
        self.record("altar")
        self.record("altar")
        self.assertEqual(len(self.diary.list_runs()), 3)
        self.assertEqual(len(self.events()), 1)

    def test_explicit_new_and_parallel_clients(self):
        self.diary.new(None)
        pending = self.diary.list_runs()[0]["id"]
        self.record("altar", client=10)
        self.record("hud", client=20, floor=3)
        self.record("hud", client=10, floor=2)
        other, first = self.diary.list_runs()
        self.assertEqual(first["id"], pending)
        self.assertEqual([e["floor"] for e in first["events"]], [None, 2])
        self.assertEqual([e["floor"] for e in other["events"]], [3])
        self.diary.new(10)
        self.assertEqual(self.events(), [])
        self.record("altar", client=10)
        self.assertEqual(len(self.diary.list_runs()), 3)
        self.assertEqual(len(self.diary.list_runs(1)), 1)
        self.assertEqual(self.diary.list_runs(0), [])

    def test_map_enrichment_and_actual_choice(self):
        a = dict(index=0, room="Ritual Trial", reward="Merchant", pos=[.32, .33])
        b = dict(index=1, room="Chalice Trial", reward="Gold Key", pos=[.32, .62])
        route = [dict(room="Hourglass Trial", pos=[.43, .63])]
        for view in (dict(rooms=[a]), dict(rooms=[b, a], confirmed=1, route=route), dict(rooms=[b])):
            self.record("rooms", column=1, view=view)
        self.record("hud")
        self.record("shop", water=500, view=dict(stock=[dict(name="Hare Foot", price=240)]))
        self.record("rooms", column=2, origin=None, view=dict(rooms=route))
        self.record("rooms", column=2, origin=[.322, .329], view=dict(rooms=route))
        events = self.events()
        self.assertEqual([e["kind"] for e in events], ["rooms", "shop", "rooms"])
        self.assertEqual(events[0]["rooms"], [b, a])
        self.assertEqual(events[0]["confirmed"], 1)
        self.assertEqual(events[0]["route"], route)
        self.assertEqual(events[0]["chosen"], a)
        self.assertIsNone(events[-1]["chosen"])

    def test_no_guessed_room(self):
        a = dict(room="Ritual Trial", pos=[.32, .33])
        for col, floor, origin, extra in ((3, 2, [.32, .33], []), (2, 3, [.32, .33], []),
                                          (2, 2, [.42, .37], []), (2, 2, None, []),
                                          (2, 2, [.32, .33], [dict(room="Escape Trial", pos=[.32, .34])])):
            with self.subTest(col=col, floor=floor, origin=origin):
                self.diary.new(48221737)
                self.record("rooms", column=1, options=[a, *extra])
                self.record("rooms", column=col, floor=floor, origin=origin, options=[a])
                self.assertIsNone(self.events()[0]["chosen"])

    def test_route_revision_and_covered_links(self):
        a = dict(index=0, room="Ritual Trial", reward="Merchant", pos=[.32, .33])
        b = dict(index=1, room="Chalice Trial", reward="Gold Key", pos=[.32, .62])
        c = dict(room="Escape Trial", reward="Silver Key", pos=[.43, .63])
        d = dict(room="Hourglass Trial", reward="Silver Key", pos=[.54, .63])
        e = dict(room="Ritual Trial", reward="Fountain", pos=[.43, .31])
        self.record("rooms", column=1, preview=[c, d], view=dict(rooms=[a, b], confirmed=1, route=[c, d]))
        update = dict(rooms=[a, b], confirmed=0, route=[e], preview=[c, d, dict(e, secret="private-account")])
        self.record("rooms", column=1, view=update)
        self.record("rooms", column=1, view=dict(update, route=[]))
        self.record("rooms", column=1, view=dict(rooms=[a], confirmed=None))
        first, = self.events()
        self.assertEqual(first["confirmed"], 0)
        self.assertEqual(first["previousRoutes"], [[b, c, d]])
        self.assertEqual(first["route"], [e])
        self.assertEqual(first["preview"], [c, d, e])
        self.assertNotIn(b"private-account", self.path.read_bytes())
        for _ in range(3):
            self.record("rooms", column=1, view=dict(update, route=[c]))
        first, = self.events()
        self.assertEqual(first["route"], [c])
        self.assertEqual(first["previousRoutes"], [[b, c, d], [a, e]])

    def test_moving_board_preserves_first_decision(self):
        a = dict(index=0, room="Ritual Trial", pos=[.2952, .4528])
        b = dict(index=0, room="Chalice Trial", pos=[.3572, .4156])
        self.record("rooms", column=-1, center=.5, view=dict(rooms=[a], confirmed=0, route=[b]))
        self.record("rooms", column=-1, center=.5003, view=dict(rooms=[dict(a, pos=[.2955, .4527])],
                                                               confirmed=0, route=[b]))
        self.assertEqual(self.events()[0]["center"], .5)
        self.record("rooms", column=0, center=.3351, origin=[.1303, .453], options=[dict(b, pos=[.1923, .4152])])
        self.record("rooms", column=-1, center=.5, options=[a])
        first, second = self.events()
        self.assertEqual(first["chosen"], a)
        self.assertEqual(first["route"], [b])
        self.assertEqual(second["column"], 0)
        self.assertIsNone(second["chosen"])

    def test_pledge_only_records_offers_and_advice(self):
        a = dict(index=0, gain="Restore 579 of your Honour", cost="Remove Diverted River",
                 reason="Low Honour", action="take", ocr="private-text", pos=[.1,.3])
        b = dict(index=1, gain="Gain Adrenaline Vial", cost="Gain Hungry Fangs", action="skip")
        full = dict(offers=[a, b], pick=0, complete=True, hint="Consider the first pledge",
                    accepted=True, panel=[0,0,.4,.8], player="secret-player")
        self.record("pledge", view=full, source="image")
        self.record("pledge", view=full, manual=True)
        self.record("pledge", view=dict(offers=[dict(index=0, gain="", cost="")]))
        self.assertFalse(self.path.exists())
        self.record("pledge", view=dict(full, offers=[dict(a, cost=""), b]))
        partial, = self.events()
        self.assertFalse(partial["complete"])
        self.assertIsNone(partial["pick"])
        self.assertFalse(partial["hint"])
        for state in (full, dict(full, offers=[b, a]), dict(full, complete=False), full):
            self.record("pledge", view=state)
        event, = self.events()
        self.assertEqual(event["at"], partial["at"])
        self.assertEqual(event["pick"], 0)
        self.assertTrue(event["complete"])
        self.assertEqual(event["offers"][0]["reason"], a["reason"])
        self.assertEqual(event["offers"][1]["cost"], b["cost"])
        self.assertIsNone(event["chosen"])
        self.assertIsNone(event["purchase"])
        self.assertNotIn("accepted", event)
        self.assertNotIn("panel", event)
        self.assertNotIn("pos", event["offers"][0])
        for secret in (b"private-text", b"secret-player", b"48221737", b"private-trial"):
            self.assertNotIn(secret, self.path.read_bytes())
        self.record("pledge", view=dict(full, offers=[dict(a, cost="Lose a random Minor Boon"), b]))
        self.assertEqual(len(self.events()), 2)

    def test_pledge_preserves_route_and_floor(self):
        a = dict(index=0, room="Chalice Trial", reward="Pledge to Kochai", pos=[.32, .33])
        b = dict(room="Ritual Trial", pos=[.43, .31])
        self.record("rooms", column=1, center=.5, water=0, view=dict(rooms=[a], confirmed=0, route=[b]))
        offers = [dict(index=0, gain="Remove Rapid Quicksand", cost="Gain a random Minor Affliction")]
        self.record("pledge", offers=offers, floor=None)
        self.assertEqual(self.events()[1]["floor"], 2)
        diary = Diary(self.path)
        hud = dict(current=1400, maximum=2100, water=0)
        self.assertIsNone(diary.resume_map(10, dict(hud, floor=4)))
        self.assertEqual(diary.resume_map(10, hud)["lastPlan"], [a, b])
        diary.record(10, dict(kind="pledge", offers=offers), dict(floor=1), {}, {})
        diary.record(10, dict(kind="rooms", column=2, origin=a["pos"], options=[b]), dict(floor=1), {}, {})
        events = diary.list_runs()[0]["events"]
        self.assertEqual([e["kind"] for e in events], ["rooms", "pledge", "rooms"])
        self.assertEqual(events[0]["chosen"], a)
        self.assertEqual(events[0]["route"], [b])
        self.assertEqual(events[-1]["floor"], 2)

    def test_shop_partial_and_exact_delta(self):
        a = dict(index=0, name="Hare Foot", price=165, pos=[.2, .3])
        b = dict(index=1, name="Enchanted Urn", price=235)
        self.record("shop", water=None, stock=[b], partial=True)
        self.record("shop", water=400, view=dict(stock=[a, b], buy=[1, 0]))
        self.record("shop", water=400, stock=[dict(a, pos=[.2, .301]), b])
        self.record("shop", water=165, stock=[a], partial=True)
        self.assertEqual(len(self.events()), 1)
        self.assertIsNone(self.events()[0]["purchase"])
        self.record("shop", water=165, stock=[a])
        self.record("shop", water=165, stock=[a])
        self.record("shop", water=0, stock=[])
        events = self.events()
        self.assertEqual(len(events), 3)
        self.assertEqual(events[0]["buy"], [1, 0])
        self.assertEqual(events[0]["purchase"], dict(name="Enchanted Urn", price=235))
        self.assertEqual(events[1]["purchase"], dict(name="Hare Foot", price=165))

    def test_no_guessed_purchase(self):
        a, b = dict(name="Hare Foot", price=200), dict(name="Holy Water", price=100)
        for water, stock in ((400, [a, b]), (450, [a]), (500, [a]), (400, []),
                             (400, [a, dict(name="Imperial Seal", price=100)])):
            with self.subTest(water=water, stock=stock):
                self.diary.new(48221737)
                self.record("shop", water=500, stock=[a, b])
                self.record("shop", water=water, stock=stock)
                self.assertIsNone(self.events()[0]["purchase"])

    def test_chests_ignore_label_movement(self):
        a = dict(name="Gold Spectrum Cache", rank=1, open=True, key="gold")
        b = dict(name="Silver Royal Cache", rank=2, open=True, key="silver")
        self.record("chests", chests=[a, b])
        self.record("chests", view=dict(chests=[b, dict(a, pos=[.2, .7])]))
        self.record("chests", chests=[b])
        self.assertEqual([len(e["chests"]) for e in self.events()], [2, 1])

    def test_tracked_chests_ignore_camera_and_preserve_corrections(self):
        first = dict(id=7, name="Silver Royal Cache", rank=1, key="silver", open=True, used=False)
        second = dict(first, id=8, rank=2, open=False)
        self.record("chests", view=dict(chests=[first]))
        self.record("chests", view=dict(chests=[first, second]))
        for i in range(8):
            self.record("chests", view=dict(chests=[second, dict(first, pos=[.25, .1*i],
                visible=i % 2 == 0, rect=[.2,.4,.3,.1])]))
        event, = self.events()
        self.assertEqual(event["chests"], [first, second])
        self.record("chests", view=dict(chests=[first, dict(second, pending=True)], chestUncertain=["silver", "private-id"]))
        event, = self.events()
        self.assertEqual(event["chestUncertain"], ["silver"])
        self.assertTrue(event["chests"][1]["pending"])
        self.record("chests", view=dict(chests=[dict(first, open=False), dict(second, used=True)]))
        event, = self.events()
        self.assertEqual([r["id"] for r in event["chests"] if r["used"]], [8])
        self.assertEqual(event["chestUncertain"], [])
        self.record("chests", view=dict(chests=[first, second]))
        event, = self.events()
        self.assertFalse(any(r["used"] for r in event["chests"]))
        self.record("chests", floor=3, view=dict(chests=[first, second]))
        self.assertEqual([e["floor"] for e in self.events()], [2,3])
        self.assertNotIn(b"private-id", self.path.read_bytes())

    def test_live_observations_with_evaluated_views(self):
        from .sekhemas import accumulate, evaluate, settings
        from .sekhemas_run import Trial, effective
        trial = Trial()
        reading = {}

        def scan(**frame):
            nonlocal reading
            trial.observe(frame)
            reading = accumulate(reading, frame)
            run = trial.snapshot()
            state = effective(settings({"goal": "relics"}), run)
            self.diary.record(9, reading, state, run, evaluate(state, reading, run))

        a = dict(room="Ritual Trial", reward="Merchant", affliction="", pos=[.4, .3])
        b = dict(room="Gauntlet Trial", reward="Gold Key", affliction="", pos=[.4, .6])
        for options in ([], [a], [b]):
            scan(kind="rooms", column=2, nodes=[a["pos"], b["pos"]], options=options,
                 preview=[], hud=dict(floor=3, current=110, maximum=124, water=400))
        scan(kind="rooms", column=3, origin=b["pos"], nodes=[[.5, .6]], options=[])
        scan(kind="hud", hud=dict(current=105, maximum=124))
        urn = dict(name="Enchanted Urn", price=220)
        foot = dict(name="Hare Foot", price=120)
        for offers in ([urn], [urn, foot], [foot, urn], [urn, foot]):
            scan(kind="shop", water=400, stock=offers)
        scan(kind="shop", water=180, stock=[foot])
        events = self.events()
        self.assertEqual([e["kind"] for e in events], ["rooms", "rooms", "shop", "shop"])
        self.assertEqual(events[0]["confirmed"], 0)
        self.assertEqual(events[0]["chosen"]["room"], "Gauntlet Trial")
        self.assertEqual(events[2]["purchase"], urn)
        self.assertEqual(events[2]["honour"], 105)
        self.assertEqual(events[3]["water"], 180)


if __name__ == "__main__":
    unittest.main()
