import math
import time
from collections.abc import Callable

MAX_FAILS = 5
LOCK_MINUTES = 15
WINDOW_SECONDS = LOCK_MINUTES * 60


class Lockout:
    """In-memory attempt counter keyed by name and address, over a sliding fifteen-minute window."""

    def __init__(self, clock: Callable[[], float] = time.time):
        self._clock = clock
        self._fails: dict[str, dict] = {}

    def minutes_left(self, key: str) -> int:
        """Return whole minutes until the key may try again, or 0."""
        entry = self._fails.get(key)
        now = self._clock()
        if entry and entry["until"] > now:
            return math.ceil((entry["until"] - now) / 60)
        return 0

    def fail(self, key: str) -> None:
        """Count one attempt and lock the key when the window holds the limit."""
        now = self._clock()
        entry = self._fails.get(key, {"times": [], "until": 0})
        times = [t for t in entry["times"] if now - t < WINDOW_SECONDS] + [now]
        locked = len(times) >= MAX_FAILS
        until = now + WINDOW_SECONDS if locked else entry["until"]
        self._fails[key] = {"times": [] if locked else times, "until": until}

    def clear(self, key: str) -> None:
        """Forget a key after a successful attempt."""
        self._fails.pop(key, None)

    def reset(self) -> None:
        """Forget every key."""
        self._fails.clear()


lockout = Lockout()
