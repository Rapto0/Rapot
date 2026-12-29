"""Compare two matching market/timeframe OHLC exports without any provider access."""

import argparse
import csv
import json
import math
from datetime import UTC, date, datetime
from pathlib import Path

from application.services.custom_indicators.core import rsi_values

FIELDS = ("open", "high", "low", "close", "volume", "rsi")


def _timestamp(raw: str) -> str:
    if len(raw) == 10 and "-" in raw:
        return date.fromisoformat(raw).isoformat()
    if raw.isdigit() and len(raw) in (10, 13):
        stamp = datetime.fromtimestamp(int(raw) / (1000 if len(raw) == 13 else 1), UTC)
    else:
        stamp = datetime.fromisoformat(raw)
    if stamp.tzinfo is None:
        raise ValueError("Saat içeren tarihlerde zaman dilimi gerekli.")
    return stamp.astimezone(UTC).isoformat()


def read_export(path: Path) -> dict:
    values = {}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        names = [name.strip().lower() for name in reader.fieldnames or ()]
        if len(set(names)) != len(names) or not {"time", *FIELDS[:4]} <= set(names):
            raise ValueError("time, open, high, low, close sütunları gerekli.")
        reader.fieldnames = names
        for row in reader:
            stamp = _timestamp(row["time"])
            if stamp in values or (values and stamp < next(reversed(values))):
                raise ValueError("Mumlar benzersiz ve artan sırada olmalı.")
            item = {k: float(row[k]) if row.get(k) else None for k in FIELDS}
            if not all(math.isfinite(x) for x in item.values() if x is not None):
                raise ValueError("Sonlu fiyat gerekli.")
            if any(item[k] is None for k in FIELDS[:4]) or not (
                0
                < item["low"]
                <= min(item["open"], item["close"])
                <= max(item["open"], item["close"])
                <= item["high"]
            ):
                raise ValueError("Geçersiz OHLC.")
            if (
                item["volume"] is not None
                and item["volume"] < 0
                or item["rsi"] is not None
                and not 0 <= item["rsi"] <= 100
            ):
                raise ValueError("Geçersiz hacim veya RSI.")
            values[stamp] = item
    if not values:
        raise ValueError("Boş CSV.")
    return values


def compare(reference: Path, rapot: Path) -> dict:
    expected = read_export(reference)
    actual = read_export(rapot)
    shared = sorted(expected.keys() & actual.keys())
    calculated = not any(row["rsi"] is not None for row in actual.values())
    if calculated:
        for row, value in zip(
            actual.values(), rsi_values([r["close"] for r in actual.values()], 14), strict=True
        ):
            row["rsi"] = value
    fields = {}
    for field in FIELDS:
        errors = [
            abs(expected[t][field] - actual[t][field])
            for t in shared
            if expected[t][field] is not None and actual[t][field] is not None
        ]
        fields[field] = {
            "compared": len(errors),
            "max_abs": max(errors, default=None),
            "mean_abs": sum(errors) / len(errors) if errors else None,
        }
    return {
        "matched": len(shared),
        "missing_in_rapot": sorted(expected.keys() - actual.keys()),
        "missing_in_reference": sorted(actual.keys() - expected.keys()),
        "rapot_rsi": "Wilder(14)" if calculated else "CSV",
        "errors": fields,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("rapot", type=Path)
    args = parser.parse_args()
    try:
        result = compare(args.reference, args.rapot)
    except (ValueError, OSError, csv.Error) as exc:
        parser.error(str(exc))
    print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
