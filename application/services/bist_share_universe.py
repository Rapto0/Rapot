"""Dated KAP equities and individually approved catalog additions.

The 12 October user audit is independently identical to the stored 14 October
official KAP pay-market snapshot. The user's certificate is included in the
display catalog, without changing the audited snapshot or equity-only alarms.
"""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

SNAPSHOT_PATH = Path(__file__).resolve().parents[2] / "data" / "bist_symbols.json"
SNAPSHOT_SHA256 = "41e445c012ea682933708fbbaf5dcb0cc7a770c0e8ffb88057129e248b5a6b0f"
CATALOG_ADDITIONS = (("DMLKT", "Gayrimenkul sertifikası"),)
CATALOG_ADDITIONS_AS_OF = "2026-12-27"


@dataclass(frozen=True, slots=True)
class ShareUniverse:
    symbols: tuple[str, ...]
    separated: tuple[tuple[str, str], ...]
    source_url: str
    audit_as_of: str
    official_corroborated_at: str
    additions: tuple[tuple[str, str], ...] = ()

    def metadata(self) -> dict:
        return {
            "source": "kap_share_snapshot_with_additions"
            if self.additions
            else "kap_verified_share_snapshot",
            "state": "ready",
            "classification": "mixed_instruments" if self.additions else "verified_equity_snapshot",
            "verified_equity_count": len(self.symbols) - len(self.additions),
            "catalog_additions": dict(self.additions),
            "catalog_additions_as_of": CATALOG_ADDITIONS_AS_OF if self.additions else None,
            "count": len(self.symbols),
            "source_total_count": len(self.symbols),
            "audit_as_of": self.audit_as_of,
            "official_corroborated_at": self.official_corroborated_at,
            "source_url": self.source_url,
            "source_snapshot_sha256": SNAPSHOT_SHA256,
            "separated_candidate_count": len(self.separated),
            "separated_candidate_classifications": dict(
                Counter(kind for _, kind in self.separated)
            ),
            "equity_membership_verified": not self.additions,
            "live_trading_status_verified": False,
            "provider_resolution_verified": False,
            "future_membership_guaranteed": False,
            "automatic_refresh": False,
        }


@lru_cache(maxsize=2)
def share_universe(*, equities_only: bool = False) -> ShareUniverse:
    """Keep the reviewed registry immutable and only promote named instruments."""
    raw = SNAPSHOT_PATH.read_bytes().replace(b"\r\n", b"\n")
    if hashlib.sha256(raw).hexdigest() != SNAPSHOT_SHA256:
        raise ValueError("BIST pay evreni dosyasının doğrulama özeti eşleşmiyor.")
    payload = json.loads(raw)
    symbols = tuple(payload["symbols"])
    separated = tuple(
        (row["symbol"], row["classification"]) for row in payload["separated_candidates"]
    )
    if (
        payload["schema"] != "rapot-bist-share-universe-v1"
        or len(set(symbols)) != 631
        or len(symbols) != 631
        or len(separated) != 174
        or len({symbol for symbol, _ in separated}) != 174
        or set(symbols).intersection(symbol for symbol, _ in separated)
    ):
        raise ValueError("BIST pay evreni kapsamı doğrulanamadı.")
    additions = () if equities_only else CATALOG_ADDITIONS
    if not set(additions).issubset(separated) or len(dict(additions)) != len(additions):
        raise ValueError("BIST ek sembol veya ürün sınıfı doğrulanamadı.")
    return ShareUniverse(
        symbols + tuple(symbol for symbol, _ in additions),
        tuple(row for row in separated if row not in additions),
        payload["source_url"],
        payload["audit_as_of"],
        payload["official_corroborated_at"],
        additions,
    )
