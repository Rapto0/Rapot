"""Validate bounded native history batches."""

from infrastructure.providers.custom_indicator_history import validate_native_request

MAX_BATCH_CHARTS = 10
MAX_BATCH_BARS = 12000


def validate_history_batch(symbol, exchange, requests):
    if not isinstance(requests, dict) or not 1 <= len(requests) <= MAX_BATCH_CHARTS:
        raise ValueError("Native history batch chart capacity exceeded")
    for timeframe, bars in requests.items():
        validate_native_request(symbol, exchange, timeframe, bars)
    if sum(requests.values()) > MAX_BATCH_BARS:
        raise ValueError("Native history batch bar capacity exceeded")
