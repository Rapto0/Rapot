"""Explicit rights by input and purpose. A provider key is never a grant."""

import json
import time
from datetime import datetime

SOURCES = frozenset(
    {
        "labyrinth",
        "pano",
        "bist_veri",
        "local",
        "yahoo",
        "historical",
        "twelvedata",
        "eodhd",
        "binance",
    }
)
PURPOSES = frozenset(
    {"acquire", "store", "derive", "display", "alarm", "delivery", "combine", "analysis"}
)


class MarketRights:
    def __init__(self, policy="", *, synthetic=False):
        self.synthetic = synthetic
        self.grants = {}
        if not policy:
            return
        try:
            entries = json.loads(policy)
            if not isinstance(entries, list):
                return
            for row in entries:
                if not isinstance(row, dict):
                    continue
                source = row["source"]
                start = datetime.fromisoformat(row["from"])
                end = datetime.fromisoformat(row["until"])
                retention = row["retention_days"]
                if (
                    source not in SOURCES
                    or not start.tzinfo
                    or not end.tzinfo
                    or start >= end
                    or not isinstance(row["evidence"], str)
                    or not row["evidence"].strip()
                    or row["audience"] != "private"
                    or row["market"] != ("Kripto" if source == "binance" else "BIST")
                    or row["fields"] != "ohlcv"
                    or type(retention) is not int
                    or retention < 0
                    or not isinstance(row["purposes"], list)
                ):
                    continue
                for purpose in row["purposes"]:
                    if purpose not in PURPOSES or row["channel"] != (
                        "telegram"
                        if purpose == "delivery"
                        else "external_ai"
                        if purpose == "analysis"
                        else "rapot"
                    ):
                        continue
                    if purpose == "store" and retention == 0:
                        continue
                    self.grants.setdefault((source, purpose), []).append(
                        (start.timestamp(), end.timestamp(), retention * 86400)
                    )
        except (ValueError, KeyError, TypeError, OverflowError, OSError, RecursionError):
            self.grants.clear()

    def allows(self, sources, *purposes, received=None):
        if (
            not isinstance(sources, (set, tuple, list, frozenset))
            or not sources
            or not purposes
            or not all(isinstance(s, str) and s in SOURCES for s in sources)
            or not set(purposes) <= PURPOSES
        ):
            return False
        if self.synthetic:
            return True
        if received is not None and type(received) not in (int, float):
            return False
        now = time.time()
        if len(set(sources)) > 1:
            purposes = (*purposes, "combine")
        return all(
            any(
                start <= now < end and (received is None or 0 <= now - received < ttl)
                for start, end, ttl in self.grants.get((source, purpose), ())
            )
            for source in sources
            for purpose in purposes
        )
