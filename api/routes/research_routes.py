"""Read-only access to an administrator's saved research."""

from fastapi import APIRouter, Depends, Request

from api.auth import User, get_current_admin_user
from api.rate_limit import limiter
from infrastructure.repositories.research_workspace_repository import list_workspaces

router = APIRouter(prefix="/research", tags=["Saved research"])


@router.get("/saved")
@limiter.limit("30/minute")
def saved_research(request: Request, user: User = Depends(get_current_admin_user)) -> list[dict]:
    return list_workspaces(user.username)
