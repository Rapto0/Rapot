"""Own the optional closed-candle projection throughout the API lifespan."""

from __future__ import annotations

import asyncio
import logging
import sqlite3
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from infrastructure.market_metrics import measure
from infrastructure.persistence.crypto_tracker_display import CryptoTrackerDisplay
from infrastructure.persistence.rsi_tracker_history import TrackerHistory, pilot_members

logger = logging.getLogger(__name__)
REFRESH_SECONDS = 30


def _measured_load(stage, load):
    # Measure CPU on the worker doing the IO and decode, not on the event loop.
    with measure(stage):
        load()


@asynccontextmanager
async def crypto_tracker_display_runtime(app, settings):
    from infrastructure.providers.market_registry import market_providers

    rights = market_providers.rights
    cache = CryptoTrackerDisplay(Path(settings.cache_database_path).parent)

    write_lock = asyncio.Lock()

    def save(observed=None):
        from application.services.advanced_alarm_market_data import get_advanced_market_data

        if not rights.allows(("binance",), "store", "derive"):
            return
        try:
            cache.checkpoint(
                observed
                if observed is not None
                else get_advanced_market_data().custom.tracker_saved_rows()
            )
        except (OSError, ValueError):
            logger.warning("Binance tracker display checkpoint could not be saved")

    try:
        if rights.allows(("binance",), "display", "derive", "store"):
            await asyncio.to_thread(_measured_load, "startup.crypto.load", cache.load)
    except (OSError, ValueError):
        logger.warning("Binance tracker display checkpoint could not be read")
    app.state.crypto_tracker_display = cache
    bist_cache = market_providers.bist_cache
    if rights.allows(("yahoo",), "display", "derive"):
        await asyncio.to_thread(bist_cache.refresh)
        app.state.bist_cached_history = bist_cache
    else:
        app.state.bist_cached_history = None
    archive = market_providers.bist_archive
    try:
        await asyncio.to_thread(_measured_load, "startup.bist.daily", archive.load)
        await asyncio.to_thread(_measured_load, "startup.bist.sessions", archive.load_sessions)
    except (sqlite3.Error, OSError, ValueError):
        logger.warning("BIST archive not loaded")
    app.state.bist_archive = archive
    archive_worker = None
    if settings.app_env == "production" and getattr(settings, "bist_archive_enabled", True):
        archive_worker = asyncio.create_task(archive.poll(bist_cache), name="bist-eod-archive")
    stop = asyncio.Event()

    async def publish(observed=None):
        async with write_lock:
            task = asyncio.create_task(asyncio.to_thread(save, observed))
            try:
                await asyncio.shield(task)
            except asyncio.CancelledError:
                await task
                raise

    async def checkpoint():
        while not stop.is_set():
            try:
                await asyncio.wait_for(stop.wait(), timeout=REFRESH_SECONDS)
            except TimeoutError:
                await publish()
                if rights.allows(("yahoo",), "display", "derive"):
                    await asyncio.to_thread(bist_cache.refresh)

    async def announce():
        from api.realtime import manager

        last = archive.market_generation
        while True:
            await asyncio.sleep(1)
            if archive.market_generation != last:
                last = archive.market_generation
                if archive.permits("display"):
                    await manager.broadcast(
                        {"type": "market_version", "market": "BIST", "version": last},
                        channel="ticker",
                    )

    worker = asyncio.create_task(checkpoint(), name="crypto-tracker-display")
    notifier = asyncio.create_task(announce(), name="market-version")
    warmup = None
    if (
        settings.app_env != "test"
        and settings.crypto_tracker_warmup_enabled
        and rights.allows(("binance",), "acquire", "store", "derive", "display")
    ):
        from application.services.crypto_tracker_warmup import warm_crypto_catalog
        from infrastructure.binance_market_gateway import market_gateway

        warmup = asyncio.create_task(
            warm_crypto_catalog(market_gateway, cache, publish), name="crypto-tracker-warmup"
        )
    try:
        yield
    finally:
        stop.set()
        notifier.cancel()
        with suppress(asyncio.CancelledError):
            await notifier
        if archive_worker is not None:
            archive_worker.cancel()
            with suppress(asyncio.CancelledError):
                await archive_worker
        app.state.bist_archive = None
        if warmup is not None:
            warmup.cancel()
            with suppress(asyncio.CancelledError):
                await warmup
        await worker
        await publish()
        app.state.crypto_tracker_display = None
        app.state.bist_cached_history = None


@asynccontextmanager
async def tracker_history_runtime(app, settings):
    from infrastructure.providers.market_registry import market_providers

    source = settings.rsi_tracker_history_source
    rights = market_providers.rights
    if not source or not rights.allows(("local",), "derive", "store", "display"):
        yield
        return
    try:
        cache = TrackerHistory(
            Path(settings.cache_database_path).parent,
            source,
            pilot_members(settings.rsi_tracker_history_symbols),
        )
    except ValueError:
        logger.warning("Tracker history source or pilot scope is invalid")
        yield
        return

    try:
        await asyncio.to_thread(cache.load)
    except (OSError, sqlite3.Error, ValueError):
        logger.warning("Tracker history could not load its sidecar")
    app.state.rsi_tracker_history = cache
    stop = asyncio.Event()

    async def prepare():
        while not stop.is_set():
            if not rights.allows(("local",), "derive", "store", "display"):
                app.state.rsi_tracker_history = None
                return
            try:
                await asyncio.to_thread(cache.refresh)
            except (OSError, sqlite3.Error):
                logger.warning("Tracker history refresh failed; keeping its last committed data")
            try:
                await asyncio.wait_for(stop.wait(), timeout=REFRESH_SECONDS)
            except TimeoutError:
                continue

    worker = asyncio.create_task(prepare(), name="tracker-closed-history")
    try:
        yield
    finally:
        stop.set()
        await worker
        app.state.rsi_tracker_history = None
