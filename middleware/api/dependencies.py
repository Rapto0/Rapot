from __future__ import annotations

import hmac
import re
import secrets
from time import time
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from middleware.broker_adapters.factory import build_broker_client
from middleware.infra.db import get_db_session
from middleware.infra.settings import settings
from middleware.services.trading_service import TradingService


def get_settings():
    return settings


def get_service(session: Annotated[Session, Depends(get_db_session)]) -> TradingService:
    return TradingService(
        session=session,
        cfg=settings,
        broker_client=build_broker_client(settings),
    )


def require_admin_enabled() -> None:
    if not settings.allow_admin_endpoints:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="admin endpoints disabled"
        )


def verify_admin_auth(
    x_admin_token: Annotated[str | None, Header(alias="X-Admin-Token")] = None,
) -> None:
    """Management credentials are separate from TradingView's webhook secret."""
    expected = settings.admin_auth_token
    if not expected or expected == settings.webhook_auth_token:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="admin authentication is not configured",
        )
    if x_admin_token is None or not secrets.compare_digest(
        x_admin_token.encode("utf-8"), expected.encode("utf-8")
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid admin token")


async def verify_webhook_auth(
    request: Request,
    x_webhook_token: Annotated[str | None, Header(alias="X-Webhook-Token")] = None,
    token: Annotated[str | None, Query(alias="token")] = None,
    signature: Annotated[str | None, Header(alias="X-Webhook-Signature")] = None,
    timestamp: Annotated[str | None, Header(alias="X-Webhook-Timestamp")] = None,
) -> None:
    if not settings.require_webhook_auth:
        return

    if signature is not None or timestamp is not None:
        signing_secret = settings.webhook_signing_secret
        if (
            signing_secret is None
            or not re.fullmatch(r"[0-9]{10}", timestamp or "")
            or not re.fullmatch(r"sha256=[0-9a-f]{64}", signature or "")
            or abs(int(time()) - int(timestamp)) > 120
        ):
            raise HTTPException(status_code=401, detail="invalid webhook signature")
        body = await request.body()
        expected_signature = hmac.digest(
            signing_secret.get_secret_value().encode("utf-8"),
            timestamp.encode("ascii") + b"." + body,
            "sha256",
        ).hex()
        if not secrets.compare_digest(signature[7:], expected_signature):
            raise HTTPException(status_code=401, detail="invalid webhook signature")
        return

    # TradingView cannot set arbitrary custom headers.
    # Allow query token fallback: /webhooks/tradingview?token=...
    provided = x_webhook_token or token
    expected = settings.webhook_auth_token
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="server misconfigured: MW_WEBHOOK_AUTH_TOKEN is not set",
        )
    if provided is None or not secrets.compare_digest(
        provided.encode("utf-8"), expected.encode("utf-8")
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid webhook token"
        )
