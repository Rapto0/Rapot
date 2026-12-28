"""Manage an administrator's saved research templates."""

import json

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, JsonValue, field_validator

from api.auth import User, get_current_admin_user
from api.rate_limit import limiter
from infrastructure.repositories.research_workspace_repository import (
    WORKSPACE_LIMIT,
    WorkspaceConflict,
    delete_workspace,
    import_workspaces,
    list_workspaces,
    save_workspace,
)

router = APIRouter(prefix="/research", tags=["Saved research"])

_CREDENTIAL_KEYS = {
    "apikey",
    "authorization",
    "clientsecret",
    "cookie",
    "cookies",
    "password",
    "secret",
    "secretkey",
    "session",
    "sessionsign",
    "token",
    "accesstoken",
    "refreshtoken",
}


class WorkspaceTemplate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=80)
    operation: str = Field(min_length=1, max_length=80)
    params: dict[str, JsonValue]

    @field_validator("name", "operation")
    @classmethod
    def single_line(cls, value: str) -> str:
        if not value.isprintable():
            raise ValueError("Ad ve işlem türü yazdırılabilir karakterlerden oluşmalıdır.")
        return value


class WorkspaceEdit(WorkspaceTemplate):
    expected_updated_at: str = Field(min_length=1, max_length=40)


class WorkspaceImport(BaseModel):
    model_config = ConfigDict(extra="forbid")

    templates: list[WorkspaceTemplate] = Field(min_length=1, max_length=WORKSPACE_LIMIT)


class WorkspaceResult(BaseModel):
    id: str
    name: str
    operation: str
    params: dict[str, JsonValue]
    updated_at: str


def _template_payload(template: WorkspaceTemplate) -> dict:
    params = template.params
    values = [params]
    while values:
        value = values.pop()
        if isinstance(value, dict):
            for key, child in value.items():
                if "".join(char for char in key.lower() if char.isalnum()) in _CREDENTIAL_KEYS:
                    raise HTTPException(422, "Şablon parametreleri bağlantı bilgisi içeremez.")
                values.append(child)
        elif isinstance(value, list):
            values.extend(value)
    try:
        size = len(json.dumps(params, ensure_ascii=False, allow_nan=False).encode("utf-8"))
    except (ValueError, RecursionError) as error:
        raise HTTPException(422, "Geçerli JSON parametreleri girin.") from error
    if size > 64 * 1024:
        raise HTTPException(422, "Bir şablonun parametreleri en fazla 64 KiB olabilir.")
    return {"name": template.name, "operation": template.operation, "params": params}


@router.get("/saved", response_model=list[WorkspaceResult])
@limiter.limit("30/minute")
def saved_research(request: Request, user: User = Depends(get_current_admin_user)) -> list[dict]:
    return list_workspaces(user.username)


@router.post("/saved", response_model=WorkspaceResult, status_code=201)
@limiter.limit("30/minute")
def create_research(
    request: Request, body: WorkspaceTemplate, user: User = Depends(get_current_admin_user)
) -> dict:
    try:
        return save_workspace(user.username, _template_payload(body))
    except WorkspaceConflict as error:
        raise HTTPException(409, str(error)) from error


@router.put("/saved/{workspace_id}", response_model=WorkspaceResult)
@limiter.limit("30/minute")
def update_research(
    request: Request,
    workspace_id: str,
    body: WorkspaceEdit,
    user: User = Depends(get_current_admin_user),
) -> dict:
    try:
        return save_workspace(
            user.username,
            _template_payload(body),
            workspace_id,
            expected_updated_at=body.expected_updated_at,
        )
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except WorkspaceConflict as error:
        raise HTTPException(409, str(error)) from error


@router.delete("/saved/{workspace_id}", response_model=WorkspaceResult)
@limiter.limit("30/minute")
def remove_research(
    request: Request,
    workspace_id: str,
    expected_updated_at: str = Query(min_length=1, max_length=40),
    user: User = Depends(get_current_admin_user),
) -> dict:
    try:
        return delete_workspace(
            user.username, workspace_id, expected_updated_at=expected_updated_at
        )
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except WorkspaceConflict as error:
        raise HTTPException(409, str(error)) from error


@router.post("/saved/import", response_model=list[WorkspaceResult], status_code=201)
@limiter.limit("15/minute")
def import_research(
    request: Request, body: WorkspaceImport, user: User = Depends(get_current_admin_user)
) -> list[dict]:
    try:
        return import_workspaces(
            user.username, [_template_payload(item) for item in body.templates]
        )
    except WorkspaceConflict as error:
        raise HTTPException(409, str(error)) from error
