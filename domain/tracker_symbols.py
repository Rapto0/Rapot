"""Binance Spot tracker symbols. Han names use catalog-backed REST history only."""

import re

CRYPTO_PAIR = re.compile(r"(?:[A-Z0-9]{1,20}|[\u4e00-\u9fff]{1,20})USDT")
