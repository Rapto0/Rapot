"""Keep the administrator calendar surface explicit when it has no feed."""

from fastapi import APIRouter, Depends, HTTPException, Request

from api.auth import User, get_current_admin_user
from api.rate_limit import limiter

router = APIRouter(tags=["Calendar"])


@router.get("/calendar")
@router.get("/api/calendar")
@limiter.limit("30/minute")
def get_calendar(request: Request, user: User = Depends(get_current_admin_user)) -> dict:
    raise HTTPException(503, "Ekonomik takvim için veri kaynağı yapılandırılmadı.")
