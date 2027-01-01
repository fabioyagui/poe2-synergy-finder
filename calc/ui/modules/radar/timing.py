"""Faixa de início recente por canal, em minutos UTC. O arquivo da Twitch inclui todos os jogos."""
import re
import time
from datetime import datetime


def starts(rows, now=None):
    now = now if now is not None else time.time()
    sessions = []
    for row in rows:
        try:
            at = datetime.fromisoformat(row["created_at"].replace("Z", "+00:00")).timestamp()
            match = re.fullmatch(r"(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?", row["duration"])
            if not match or not now - 30 * 86400 <= at <= now:
                continue
            h, m, s = (int(value or 0) for value in match.groups())
            sessions.append((at, at + h * 3600 + m * 60 + s))
        except (ValueError, KeyError, TypeError):
            continue
    merged = []
    for at, end in sorted(sessions):
        if merged and at <= merged[-1][1] + 2700:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([at, end])
    times = [int(at // 60) % 1440 for at, end in reversed(merged) if end - at >= 1800][:12]
    n = len(times)
    if n < 5:
        return dict(count=n)
    # Janela de até três horas que reúne mais inícios, inclusive atravessando meia-noite.
    def window(start, width):
        offsets = [(t - start) % 1440 for t in times]
        inside = [d for d in offsets if d <= width]
        return len(inside), -max(inside), -next(i for i, d in enumerate(offsets) if d <= width)
    for width in (30, 180):
        first = max(times, key=lambda t: window(t, width))
        hits, negative_width, _ = window(first, width)
        if hits * 4 >= n * 3:
            break
    if hits * 2 < n:
        return dict(count=n)
    lo, hi = (first // 15) * 15, ((first - negative_width + 14) // 15) * 15
    hits = sum((t - lo) % 1440 <= hi - lo for t in times)
    return dict(count=n, hits=hits, start=lo, end=hi % 1440)
