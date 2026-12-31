"""Time and provenance sent to charts, independently of presentation timezone."""

import hashlib
from collections import OrderedDict
from datetime import UTC, date, datetime, timedelta
from threading import Lock
from time import monotonic

from infrastructure.providers.bist_archive import CALC_VERSION, FAST_PERIODS
from infrastructure.providers.bist_cached_history import _close_timestamp
from infrastructure.providers.bist_intraday_archive import PERIODS
from infrastructure.providers.exchange_calendar import ISTANBUL, bist_regular_end


def iso(stamp):
    return datetime.fromtimestamp(stamp, UTC).isoformat() if stamp is not None else None


def version(*parts):
    return hashlib.sha256(repr(parts).encode()).hexdigest()[:24]


class RestHistoryVersions:
    """Pin observed REST pages, without claiming an exchange revision identifier.

    Keep only digests. An open last candle may change without invalidating
    history. A changed closed page, scope or expired cursor requires a reload.
    """

    def __init__(self):
        self._lock = Lock()
        self._views = OrderedDict()

    def observe(self, session, payload, before, limit, token):
        scope = (session, payload["symbol"], payload["timeframe"], payload["source"])
        rows = payload["candles"]
        stable = rows[:-1] if payload.get("forming") else rows
        digest = version(scope, "binance-utc-v1", stable)
        now = monotonic()
        with self._lock:
            if before is None:
                key = "rest-" + digest
                if token and token != key:
                    return None
                if key not in self._views:
                    self._views[key] = (scope, now, {})
                    if len(self._views) > 128:
                        self._views.popitem(last=False)
                self._views.move_to_end(key)
                self._views[key] = (scope, now, self._views[key][2])
                return key
            if not token:
                return None  # legacy, unpinned request
            view = self._views.get(token)
            if not view or view[0] != scope or now - view[1] > 1800:
                return None
            pages = view[2]
            cursor = (before, limit)
            if cursor not in pages and len(pages) >= 32:
                return None
            if pages.setdefault(cursor, digest) != digest:
                del self._views[token]
                return None
            self._views.move_to_end(token)
            return token


rest_history_versions = RestHistoryVersions()


def bist_version(archive, adapter, symbol, tf):
    if adapter is archive:
        daily = archive.records.get(symbol, {})
        fast = archive.intraday.get(symbol, {})
        return version(
            CALC_VERSION,
            symbol,
            tf,
            daily.get("data_epoch", archive.etag),
            fast.get("data_epoch", fast.get("end")),
            daily.get("inputs"),
            fast.get("inputs"),
            fast.get("revision"),
            daily.get("adjustment_factor"),
            daily.get("date"),
            symbol in archive.adjustment_warnings,
        )
    if hasattr(adapter, "versions"):
        return version(CALC_VERSION, adapter.source, symbol, tf, adapter.versions.get(symbol))
    return None


def bist_times(rows, tf, record, intraday, session):
    if not rows:
        return {"warmup_reason": "Mum yok"}
    last = rows[-1]
    if tf in FAST_PERIODS:
        start = datetime.fromisoformat(last["time"])
        end = min(
            start + timedelta(minutes=15 * PERIODS[tf]),
            bist_regular_end(start.astimezone(ISTANBUL).date()),
        ).timestamp()
        stamp = min(end, intraday.get("end", end))
        received = intraday.get("received_complete", intraday.get("received"))
        if last.get("incomplete") and session and session["end"] < end:
            last["forming"] = True
    else:
        end = _close_timestamp(date.fromisoformat(last.get("end", last["time"])[:10]))
        stamp = session["end"] if session else end
        received = (
            session.get("received_complete", session.get("received"))
            if session
            else record.get("last_price", {}).get("received_at")
        )
        if last.get("forming"):
            end = None
    return {
        "provider_time": iso(stamp),
        "received_at": iso(received),
        "candle_end": iso(end),
        "calculation_version": CALC_VERSION,
        "warmup_reason": "Kısa seans bloğu · teyit bekleniyor"
        if last.get("scheduled_short")
        else "Eksik aralık"
        if last.get("incomplete")
        else "Kısa geçmiş"
        if len(rows) < 15
        else None,
    }


def crypto_times(payload, now):
    from application.services.crypto_tracker_warmup import bar_end

    tf = payload["timeframe"]
    rows = payload["candles"]
    if not rows:
        return {"warmup_reason": "Mum yok"}
    last = rows[-1]
    start = datetime.fromisoformat(last["time"]).replace(tzinfo=UTC)
    end = bar_end(start, tf)
    if "last_base_open_ms" in last:
        base = datetime.fromtimestamp(last["last_base_open_ms"] / 1000, UTC)
        last["last_base_closed"] = bar_end(base, "1" + tf[1:]) <= now
    last["forming"] = end > now
    return {
        "forming": end > now,
        "candle_end": end.isoformat(),
        "received_at": now.isoformat(),
        "provider_time": end.isoformat() if end <= now else None,
        "calculation_version": "binance-utc-v1",
        "warmup_reason": "Kısa geçmiş" if len(rows) < 15 else None,
    }
