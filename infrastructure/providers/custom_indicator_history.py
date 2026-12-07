"""Validate native indicator history requests."""

import re

MAX_NATIVE_BARS = 12000
MAX_WIRE_BYTES = 12 * 1024 * 1024
SESSION_KEYS = ("timezone", "session", "session_regular", "session_holidays", "corrections")


def validate_native_request(symbol, exchange, timeframe, bars):
    pattern = r"[A-Z0-9]{1,20}" if exchange == "BIST" else r"[A-Z0-9]{2,20}USDT"
    if exchange not in {"BIST", "BINANCE"} or not re.fullmatch(pattern, symbol):
        raise ValueError("Özel gösterge sembolü desteklenmiyor.")
    match = re.fullmatch(r"([1-9][0-9]*)([SDWM]?)", timeframe)
    if not match:
        raise ValueError("Native gösterge periyodu desteklenmiyor.")
    number, unit = int(match[1]), match[2]
    valid = (
        number in {1, 5, 10, 15, 30, 45}
        if unit == "S"
        else number <= {"": 1440, "D": 365, "W": 52, "M": 12}[unit]
    )
    if (
        not valid
        or isinstance(bars, bool)
        or not isinstance(bars, int)
        or not 2 <= bars <= MAX_NATIVE_BARS
    ):
        raise ValueError("Native gösterge geçmişi kapasite sınırını aşıyor.")
