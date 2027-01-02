import unittest

from .sekhemas import accumulate, evaluate, settings
from .sekhemas_read import parse
from .sekhemas_route import remember_plan


def option(pos, room="Chalice Trial", reward="Bronze Key", affliction=""):
    return dict(pos=pos, room=room, reward=reward, affliction=affliction)


a, b, c, d = [.58, .37], [.58, .45], [.64, .4], [.64, .48]


def frame(rows=(), nodes=(a,b), **extra):
    return dict(kind="rooms", column=4, options=list(rows), nodes=list(nodes), step=.107, aspect=1.87,
                water=911, **extra)


class Decision(unittest.TestCase):
    def test_covered_column_keeps_fixed_map_and_accepts_new_hover(self):
        origin = [.523, .41]
        first = frame([option(a)], center=.495, origin=origin, future=[c], edges=[[a,c]],
                      preview=[option(c, "Ritual Trial")])
        current = accumulate({}, first)
        for sign in (-1, 1):
            with self.subTest(sign=sign):
                skew = .495 + sign * .107/1.87
                hovered = dict(frame([option(b, "Gauntlet Trial")], [b], center=skew,
                                cards=[[.46,.24,.23,.17]]), column=4-sign, step=.1059)
                stable = accumulate(current, hovered)
                self.assertEqual((stable["column"], stable["center"], stable["step"]), (4,.495,.107))
                self.assertEqual(stable["origin"], origin)
                self.assertEqual(stable["nodes"], [a,b])
                self.assertEqual(stable["edges"], [[a,c]])
                self.assertEqual(stable["cards"], hovered["cards"])
                view = evaluate({}, stable)
                self.assertEqual(view["column"], 4)
                self.assertEqual(view["confirmed"], 0)
                self.assertEqual(view["route"][0]["room"], "Ritual Trial")
                hidden = dict(hovered, nodes=[], options=[], column=None)
                self.assertEqual(accumulate(stable, hidden)["nodes"], [a,b])
                # If the first frame was covered, a full frame fixes its numbering.
                restored = accumulate(accumulate({}, hovered), first)
                self.assertEqual((restored["center"], restored["column"]), (.495,4))
                self.assertEqual(restored["nodes"], [a,b])
                self.assertEqual(len(restored["options"]), 2)

    def test_actual_slide_and_new_floor_override_pitch_lock(self):
        first = frame([option(a)], center=.495, hud={"floor":1})
        pitch = .107 / 1.87
        shifted = [[x+pitch, y] for x,y in (a,b)]
        new = frame(nodes=shifted, center=.495+pitch, cards=[[.46,.24,.23,.17]])
        stable = accumulate(accumulate({}, first), new)
        self.assertEqual(stable["center"], new["center"])
        self.assertEqual(len(stable["nodes"]), 2)
        self.assertAlmostEqual(stable["nodes"][0][0], shifted[0][0], places=4)
        self.assertEqual(stable["options"][0]["pos"], stable["nodes"][0])
        for change in (dict(hud={"floor":2}, step=.1072), dict(step=.13), dict(aspect=1.73)):
            fresh = accumulate(accumulate({}, first), dict(first, options=[], nodes=[b], **change))
            self.assertEqual(fresh["nodes"], [b])
            self.assertFalse(fresh["options"])
            self.assertEqual(fresh["step"], change.get("step", .107))

    def test_live_board_slide_while_advancing_and_back(self):
        start = [.2952, .4528]
        one, fork, right = [.3572, .4156], [.4142, .4573], [.4711, .4991]
        r = accumulate({}, dict(frame([option(start)], [start], center=.4996,
            future=[one, fork, right], edges=[[start, one], [one, fork], [fork, right]],
            preview=[option(one, "Ritual Trial"), option(fork, "Escape Trial"), option(right)]), column=-1))
        remember_plan(r, evaluate({}, r))
        self.assertEqual(len(r["lastPlan"]), 4)
        shifted = [.1923, .4152]
        r = accumulate(r, dict(frame(nodes=[shifted], center=.3348, origin=[.1304,.4528]), column=0))
        self.assertEqual(len(r["history"]), 1)
        self.assertEqual(len(r["previousPlan"]), 3)
        self.assertEqual(evaluate({}, r)["confirmed"], 0)
        self.assertEqual(len(evaluate({}, r)["route"]), 2)
        r = accumulate(r, dict(frame(nodes=[one], center=.4996, origin=start), column=0))
        self.assertEqual(len(r["nodes"]), 1)
        self.assertEqual(len(r["future"]), 2)
        self.assertAlmostEqual(r["nodes"][0][0], one[0], places=3)
        self.assertEqual([s["room"] for s in evaluate({}, r)["route"]], ["Escape Trial","Chalice Trial"])
        # A popup over the completed room must not turn back the clock.
        back = accumulate(r, dict(frame([option(start)], [start], center=.4996), column=-1))
        self.assertEqual(back["column"], 0)
        self.assertEqual(back["options"][0]["room"], "Ritual Trial")
        self.assertEqual(len(back["nodes"]), 1)

    def test_retain_plan_while_rechecking_and_extend_after_hover(self):
        r = accumulate({}, frame([option(a)], [a], future=[c], edges=[[a,c]], preview=[option(c)]))
        remember_plan(r, evaluate({}, r))
        next_map = dict(frame([], [c,d], origin=a, future=[[.70,.4]], edges=[[c,[.70,.4]]]), column=5)
        r = accumulate(r, next_map)
        self.assertFalse(evaluate({}, r)["complete"])
        self.assertEqual(evaluate({}, r)["previousPlan"][0]["pos"], c)
        r = accumulate(r, dict(next_map, options=[option(d, "Gauntlet Trial")], preview=[option([.70,.4])]))
        self.assertTrue(evaluate({}, r)["complete"])
        self.assertEqual(evaluate({}, r)["route"][0]["pos"], [.70,.4])
        remember_plan(r, evaluate({}, r))
        self.assertEqual(len(r["lastPlan"]), 2)

    def test_guidance_without_claiming_an_unread_room(self):
        only = evaluate({}, accumulate({}, frame(nodes=[a])))
        self.assertEqual(only["action"], "only")
        self.assertIsNone(only["confirmed"])
        self.assertEqual(only["target"], a)
        unsure = evaluate({}, accumulate({}, frame(nodes=[a], cards=[[.4,.3,.2,.2]])))
        self.assertFalse(unsure["action"])
        self.assertEqual(evaluate({},frame([option(a), option(b)]))["action"], "any")
        for state, run in [({"afflictions":["Veiled Sight"]}, {}),
                           ({}, {"relicEffects":["Rooms are unknown on the Trial Map"]})]:
            hidden = evaluate(state, frame(), run)
            self.assertEqual(hidden["action"], "any")
            self.assertIn("ocultas", hidden["warning"])
            self.assertIsNone(hidden["confirmed"])
            saved = evaluate(state, frame(previousPlan=[option(a)]), run)
            self.assertEqual(saved["action"], "saved")
            self.assertEqual(saved["target"], a)
        partial = evaluate({"afflictions":["Purple Smoke"]},frame([option(a,affliction="?"), option(b,"Gauntlet Trial")]))
        self.assertTrue(partial["complete"])
        self.assertIn("Purple Smoke",partial["warning"])
        self.assertEqual(partial["confirmed"], 0)
        self.assertFalse(evaluate({},frame([option(a,affliction="?"), option(b)]))["complete"])

    def test_type_only_avoids_gauntlet_without_confirming_details(self):
        gauntlet = dict(option(a, "Gauntlet Trial", "", "?"), typeOnly=True)
        ritual = dict(option(b, "Ritual Trial", "", "?"), typeOnly=True)
        for lang, uncertain in (("pt", "incerto"), ("en", "unknown")):
            for known in ([gauntlet], [gauntlet, ritual], [ritual]):
                result = evaluate(dict(lang=lang), frame(known))
                self.assertEqual(result["target"], b)
                self.assertEqual(result["action"], "avoid")
                self.assertIn(uncertain if len(known) == 1 and known[0] == gauntlet else "Ritual", result["hint"])
                self.assertFalse(result["complete"])
                self.assertIsNone(result["confirmed"])
                self.assertFalse(result["warning"])
        self.assertFalse(evaluate(dict(avoidGauntlet=False), frame([gauntlet, ritual]))["action"])
        self.assertFalse(evaluate({}, frame([option(a, "Gauntlet Trial")]))["action"])
        self.assertFalse(evaluate({}, frame([gauntlet], nodes=[a], cards=[[.4,.3,.2,.2]]))["action"])
        current = accumulate({}, frame([option(a), option(b, "Ritual Trial")]))
        current = accumulate(current, frame([ritual]))
        self.assertTrue(evaluate({}, current)["complete"])

    def test_hide_types_respects_position_and_never_infers_a_type(self):
        for smoke in ("Red Smoke", "Veiled Sight"):
            state = dict(afflictions=[smoke])
            for prior in ([], [option(c)]):
                result = evaluate(state, frame(previousPlan=prior, edges=[[a,c],[b,c],[b,d]]))
                self.assertEqual(result["action"], "any")
                self.assertIn("qualquer", result["hint"])
                self.assertIsNone(result["target"])
            result = evaluate(state, frame(lastPlan=[option(b)], previousPlan=[option(a)]))
            self.assertEqual((result["action"], result["target"]), ("saved", b))
            result = evaluate(state, frame(previousPlan=[option(a, "Gauntlet Trial")]))
            self.assertEqual((result["action"], result["target"]), ("avoid", b))
            self.assertIn("incerto", result["hint"])
        hidden = dict(option(a, "Unknown Trial"), hiddenRoom=True)
        result = evaluate({}, frame([hidden, dict(hidden, pos=b)]))
        self.assertEqual(result["action"], "any")
        self.assertFalse(result["complete"])
        self.assertIn("tipo oculto", result["warning"])
        self.assertFalse(result["vision"]["names"])
        self.assertFalse(evaluate({}, frame())["action"])

    def test_partial_vision_gives_a_known_alternative_priority_over_lookahead(self):
        gauntlet = option(a, "Gauntlet Trial", "Honour Tabana")
        chalice = option(b, "Chalice Trial", "Bronze Key")
        urgent = dict(goal="safe", honour=10)
        board = frame([gauntlet, chalice], edges=[[a,c], [b,d]],
                      preview=[option(c, reward="Merchant"), option(d, reward="Bronze Key")])
        self.assertEqual(evaluate(urgent, board)["confirmed"], 0)
        limited = dict(urgent, afflictions=["Purple Smoke"])
        actual = evaluate(limited, board)
        self.assertEqual(actual["confirmed"], 1)
        self.assertEqual(actual["route"][0]["pos"], d)
        self.assertNotIn("cura urgente", actual["rooms"][1]["reason"])
        self.assertEqual(evaluate(dict(limited, avoidGauntlet=False), board)["confirmed"], 0)
        fork = frame([chalice], [b], edges=[[b,c], [b,d]],
                     preview=[dict(gauntlet, pos=c), dict(chalice, pos=d)])
        self.assertEqual(evaluate(limited, fork)["route"][0]["pos"], d)
        uncertain = evaluate(dict(afflictions=["Golden Smoke"]), frame([gauntlet]))
        self.assertEqual((uncertain["action"], uncertain["target"]), ("avoid", b))
        self.assertIsNone(uncertain["confirmed"])

    def test_hidden_and_stable_centers(self):
        reading = accumulate({}, frame())
        reading = accumulate(reading, frame([option(a, "Gauntlet Trial")]))
        self.assertIsNone(evaluate({}, reading)["confirmed"])
        bottom = frame([], [b], preview=[option([.581, .453])], cards=[[.49,.24,.18,.17]])
        reading = accumulate(reading, bottom)
        for _ in range(3):
            reading = accumulate(reading, frame([], []))
            result = evaluate({}, reading)
            self.assertEqual(result["expected"], 2)
            self.assertEqual(result["confirmed"], 1)
            self.assertEqual(result["rooms"][0]["pos"], b)
        self.assertIsNone(evaluate({}, accumulate(reading, dict(frame(), column=5)))["confirmed"])

    def test_pending_affliction_and_single(self):
        r = accumulate({}, frame([option(a)], [a], cards=[[.41,.2,.24,.11]]))
        self.assertFalse(evaluate({}, r)["complete"])
        r = accumulate(r, frame([], [a]))
        self.assertEqual(evaluate({}, r)["confirmed"], 0)
        r = accumulate(r, frame([option(b, affliction="?")]))
        self.assertFalse(evaluate({}, r)["complete"])
        r = accumulate(r, frame([option(b, affliction="Low Rivers")]))
        r = accumulate(r, frame([option(b)]))
        self.assertEqual(r["options"][1]["affliction"], "Low Rivers")

    def test_route_uses_only_linked_previews(self):
        r = accumulate({},frame([option(b), option(a)], future=[c, d], edges=[[a,c],[b,d]],
                       preview=[option(c,"Gauntlet Trial"),option(d,reward="Merchant")]))
        result = evaluate({}, r)
        self.assertEqual(result["confirmed"], 1)
        self.assertEqual([room["pos"] for room in result["route"]], [d])
        advanced = accumulate(r, dict(frame([], [d]), column=5))
        self.assertEqual([x["pos"] for x in advanced["options"]], [d])
        self.assertFalse(advanced["preview"])
        self.assertEqual(len(advanced["nodes"]),1)

    def test_low_rivers_explanation(self):
        words = [("Hourglass Trial",400,200,200,18),("Awards a Large Sacred Water Fountain",340,250,320,19),
                 ("50% less Sacred Water found",370,298,260,18)]
        self.assertEqual(parse(words,1000,1000)[0]["affliction"], "Low Rivers")

    def test_shop_scroll_and_spend(self):
        x, y, z = (dict(name=n,price=300,pos=a) for n in ("Silver Tongue","Hare Foot","Ornate Dagger"))
        page = dict(kind="shop", stock=[x,y], water=1200)
        scroll = accumulate(page, dict(page,stock=[y,z]))
        self.assertEqual(len(scroll["stock"]), 3)
        self.assertIsNone(scroll["stock"][-1]["pos"])
        self.assertEqual(evaluate({},scroll)["buy"][0], 2)
        after = accumulate(scroll,dict(page,stock=[y,z],water=900))
        self.assertEqual(len(after["stock"]),2)
        self.assertFalse(evaluate({},dict(after,partial=True))["buy"])

    def test_paused_chests(self):
        x,y = [dict(name=n,pos=pos) for n,pos in (("Silver Royal Cache",a),("Bronze Boots Cache",b))]
        scene = dict(kind="chests", chests=[x,y], hud=dict(silver=1,bronze=1,floor=1))
        paused = accumulate(scene,dict(scene,paused=True,chests=[y]))
        view = evaluate({},paused)
        self.assertEqual(len(view["chests"]),2)
        self.assertIsNone(view["chests"][0]["pos"])
        self.assertTrue(view["chests"][0]["open"])
        self.assertFalse(view["chests"][1]["open"])

    def test_preference_type(self):
        self.assertTrue(settings({})["avoidGauntlet"])
        with self.assertRaises(ValueError):
            settings({"avoidGauntlet":"no"})
