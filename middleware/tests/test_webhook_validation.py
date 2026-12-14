from __future__ import annotations

import hmac
import json
from datetime import datetime, timedelta
from time import time

import pytest
from pydantic import SecretStr

from middleware.infra.settings import settings
from middleware.infra.time import UTC


def test_webhook_rejects_unknown_signal_code(client, sample_buy_payload):
    payload = dict(sample_buy_payload)
    payload["signalCode"] = "UNKNOWN"
    response = client.post("/webhooks/tradingview", json=payload)
    assert response.status_code == 422


def test_webhook_rejects_side_mismatch(client, sample_buy_payload):
    payload = dict(sample_buy_payload)
    payload["signalCode"] = "H_PAH"
    payload["side"] = "BUY"
    response = client.post("/webhooks/tradingview", json=payload)
    assert response.status_code == 422


def test_webhook_rejects_symbol_ticker_mismatch(client, sample_buy_payload):
    payload = dict(sample_buy_payload)
    payload["ticker"] = "ETHUSDT"
    response = client.post("/webhooks/tradingview", json=payload)
    assert response.status_code == 422


def test_webhook_rejects_extra_field(client, sample_buy_payload):
    payload = dict(sample_buy_payload)
    payload["unexpected"] = "x"
    response = client.post("/webhooks/tradingview", json=payload)
    assert response.status_code == 422


def test_webhook_rejects_unknown_source(client, sample_buy_payload):
    payload = dict(sample_buy_payload)
    payload["source"] = "OtherEngine"
    response = client.post("/webhooks/tradingview", json=payload)
    assert response.status_code == 422


def test_webhook_rejects_unsupported_schema_version(client, sample_buy_payload):
    payload = dict(sample_buy_payload)
    payload["schemaVersion"] = 2
    response = client.post("/webhooks/tradingview", json=payload)
    assert response.status_code == 422


def test_webhook_rejects_missing_auth_token(sample_buy_payload):
    from fastapi.testclient import TestClient

    from middleware.api.main import app

    with TestClient(app) as unauth_client:
        response = unauth_client.post("/webhooks/tradingview", json=sample_buy_payload)
    assert response.status_code == 401


def test_webhook_allows_query_token(sample_buy_payload):
    from fastapi.testclient import TestClient

    from middleware.api.main import app

    with TestClient(app) as query_token_client:
        response = query_token_client.post(
            "/webhooks/tradingview?token=test-token", json=sample_buy_payload
        )
    assert response.status_code == 200


@pytest.mark.parametrize("case", ["valid", "altered", "expired", "missing_timestamp"])
def test_signed_relay_verifies_timestamp_and_raw_webhook_body(client, sample_buy_payload, case):
    key = b"local-acceptance-signing-test-fixture"
    settings.webhook_signing_secret = SecretStr(key.decode("ascii"))
    stamp = str(int(time()) - (121 if case == "expired" else 0))
    body = json.dumps(sample_buy_payload).encode("utf-8")
    signature = hmac.digest(key, stamp.encode("ascii") + b"." + body, "sha256").hex()
    headers = {"X-Webhook-Signature": "sha256=" + signature, "Content-Type": "application/json"}
    if case != "missing_timestamp":
        headers["X-Webhook-Timestamp"] = stamp
    if case == "altered":
        body += b" "
    response = client.post("/webhooks/tradingview", content=body, headers=headers)
    assert response.status_code == (200 if case == "valid" else 401)


def test_webhook_auth_can_be_disabled_for_controlled_local_runs(sample_buy_payload):
    from fastapi.testclient import TestClient

    from middleware.api.main import app

    settings.require_webhook_auth = False
    settings.webhook_auth_token = None

    with TestClient(app) as local_client:
        response = local_client.post("/webhooks/tradingview", json=sample_buy_payload)
    assert response.status_code == 200


def test_webhook_rejects_future_bar_time_by_temporal_guard(client, sample_buy_payload):
    settings.max_signal_future_skew_seconds = 5
    payload = dict(sample_buy_payload)
    future_time = datetime.now(UTC) + timedelta(minutes=2)
    payload["barTime"] = int(future_time.timestamp() * 1000)

    response = client.post("/webhooks/tradingview", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "rejected"
    assert "future" in (data["risk_reason"] or "").lower()
