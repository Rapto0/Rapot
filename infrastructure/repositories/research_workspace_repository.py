"""Owner-scoped persistence for portfolios and reusable research queries."""

from __future__ import annotations

import json
from datetime import UTC
from uuid import uuid4

from sqlalchemy import func, select, text

from db_session import get_session_factory
from infrastructure.time import utc_now_naive
from models import ResearchWorkspace

WORKSPACE_LIMIT = 100


class WorkspaceConflict(ValueError):
    """The owner reached capacity or the saved revision changed."""


def _revision(row: ResearchWorkspace) -> str:
    return row.updated_at.replace(tzinfo=UTC).isoformat()


def _result(row: ResearchWorkspace) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "operation": row.operation,
        "params": json.loads(row.params_json),
        "updated_at": _revision(row),
    }


def list_workspaces(owner: str) -> list[dict]:
    with get_session_factory()() as session:
        rows = session.scalars(
            select(ResearchWorkspace)
            .where(ResearchWorkspace.owner == owner)
            .order_by(ResearchWorkspace.updated_at.desc(), ResearchWorkspace.id)
            .limit(WORKSPACE_LIMIT)
        )
        return [_result(row) for row in rows]


def _assign(row: ResearchWorkspace, payload: dict) -> None:
    row.name = payload["name"]
    row.operation = payload["operation"]
    row.params_json = json.dumps(payload["params"], ensure_ascii=False, allow_nan=False)
    row.updated_at = utc_now_naive()


def import_workspaces(owner: str, payloads: list[dict]) -> list[dict]:
    with get_session_factory()() as session:
        session.execute(text("BEGIN IMMEDIATE"))
        count = session.scalar(
            select(func.count())
            .select_from(ResearchWorkspace)
            .where(ResearchWorkspace.owner == owner)
        )
        if count + len(payloads) > WORKSPACE_LIMIT:
            raise WorkspaceConflict(f"En fazla {WORKSPACE_LIMIT} araştırma kaydedilebilir.")
        rows = []
        for payload in payloads:
            row = ResearchWorkspace(id=str(uuid4()), owner=owner, created_at=utc_now_naive())
            _assign(row, payload)
            rows.append(row)
        session.add_all(rows)
        session.flush()
        results = [_result(row) for row in rows]
        session.commit()
        return results


def save_workspace(
    owner: str,
    payload: dict,
    workspace_id: str | None = None,
    *,
    expected_updated_at: str | None = None,
) -> dict:
    if workspace_id is None:
        return import_workspaces(owner, [payload])[0]
    with get_session_factory()() as session:
        session.execute(text("BEGIN IMMEDIATE"))
        row = session.scalar(
            select(ResearchWorkspace).where(
                ResearchWorkspace.id == workspace_id, ResearchWorkspace.owner == owner
            )
        )
        if row is None:
            raise LookupError("Kayıt bulunamadı.")
        if expected_updated_at is not None and _revision(row) != expected_updated_at:
            raise WorkspaceConflict(
                "Şablon başka bir işlemde güncellendi. Son kaydı açıp birleştirin."
            )
        _assign(row, payload)
        session.flush()
        result = _result(row)
        session.commit()
        return result


def delete_workspace(
    owner: str, workspace_id: str, *, expected_updated_at: str | None = None
) -> dict:
    with get_session_factory()() as session:
        session.execute(text("BEGIN IMMEDIATE"))
        row = session.scalar(
            select(ResearchWorkspace).where(
                ResearchWorkspace.id == workspace_id, ResearchWorkspace.owner == owner
            )
        )
        if row is None:
            raise LookupError("Kayıt bulunamadı.")
        if expected_updated_at is not None and _revision(row) != expected_updated_at:
            raise WorkspaceConflict("Şablon değişti. Son halini kontrol edip tekrar deneyin.")
        result = _result(row)
        session.delete(row)
        session.commit()
        return result
