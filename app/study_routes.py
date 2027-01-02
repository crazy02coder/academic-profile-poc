"""Endpoints of the literature review, the two thesis checks and the CV comparison. All but the last run as background jobs that the page polls."""
from __future__ import annotations

import base64
import binascii
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from . import ai_settings, ai_trace, cv_match, literature, thesis_check

router = APIRouter(prefix="/api")


class ReviewIn(BaseModel):
    q: str = Field(min_length=5, max_length=500)
    level: Literal["odev", "yl", "dr"] = "yl"
    since: int = Field(0, ge=0, le=2100)
    refresh: bool = False


@router.post("/literature")
async def literature_start(body: ReviewIn):
    try:
        job = literature.start(body.q, body.level, body.since, body.refresh)
    except RuntimeError as exc:
        raise HTTPException(429, str(exc)) from exc
    return {"id": job["id"], "state": job["state"]}


@router.get("/literature/{key}")
async def literature_status(key: str):
    job = literature.get(key)
    if not job:
        raise HTTPException(404, "Tarama bulunamadı; yeniden başlat.")
    return {k: job.get(k) for k in ("id", "state", "stage", "result", "error") if job.get(k) is not None}


async def _body(request: Request) -> bytes:
    """Reads an uploaded file and stops as soon as it passes the limit."""
    raw = bytearray()
    async for part in request.stream():
        raw += part
        if len(raw) > thesis_check.MAX_BYTES:
            raise HTTPException(413, f"Dosya en çok {thesis_check.MAX_BYTES // 1_000_000} MB olabilir.")
    if not raw:
        raise HTTPException(422, "Dosya boş.")
    return bytes(raw)


@router.get("/thesis-check/info")
async def thesis_info():
    cfg = ai_settings.resolved()
    return {"provider": cfg["label"] if cfg["key"] or cfg["provider"] == "custom" else ""}


@router.post("/thesis-check/guide")
async def thesis_guide(request: Request, name: str = ""):
    try:
        return {"id": await thesis_check.add_guide(name[:200], await _body(request))}
    except thesis_check.ThesisError as exc:
        raise HTTPException(422, f"Kılavuz: {exc}") from exc


@router.post("/thesis-check")
async def thesis_start(request: Request, name: str = "", level: Literal["yl", "dr"] = "yl", guide: str = "", ai: bool = True):
    raw = await _body(request)
    try:
        return thesis_check.public(thesis_check.start(name[:200], raw, level, guide, ai))
    except thesis_check.ThesisError as exc:
        raise HTTPException(429, str(exc)) from exc


@router.get("/thesis-check/{key}")
async def thesis_status(key: str):
    job = thesis_check.JOBS.get(key)
    if not job:
        raise HTTPException(404, "Bu kontrolün sonucu artık durmuyor; tezi yeniden yükle.")
    return thesis_check.public(job)


@router.delete("/thesis-check/{key}")
async def thesis_delete(key: str):
    return {"deleted": thesis_check.remove(key)}


@router.post("/ai-trace")
async def trace_start(request: Request, name: str = ""):
    raw = await _body(request)
    try:
        return ai_trace.public(ai_trace.start(name[:160], raw))
    except thesis_check.ThesisError as exc:
        raise HTTPException(429, str(exc)) from exc


@router.get("/ai-trace/{key}")
async def trace_status(key: str):
    job = ai_trace.JOBS.get(key)
    if not job:
        raise HTTPException(404, "Bu incelemenin sonucu artık durmuyor; tezi yeniden yükle.")
    return ai_trace.public(job)


@router.delete("/ai-trace/{key}")
async def trace_delete(key: str):
    return {"deleted": ai_trace.remove(key)}


class CvIn(BaseModel):
    name: str = Field("", max_length=200)
    data: str = Field(min_length=20, max_length=cv_match.MAX_BYTES * 4 // 3 + 8)
    person: str = Field(min_length=3, max_length=120)
    job: str = Field(min_length=60, max_length=30_000)
    title: str = Field("", max_length=200)


@router.post("/cv-match")
async def cv_compare(body: CvIn):
    """The CV lives only as long as this request; nothing of it is stored."""
    try:
        raw = base64.b64decode(body.data, validate=True)
        return await cv_match.compare(body.name, raw, body.person, body.job, body.title.strip())
    except binascii.Error as exc:
        raise HTTPException(422, "Dosya okunamadı; yeniden seç.") from exc
    except thesis_check.ThesisError as exc:
        raise HTTPException(422, str(exc)) from exc
    except ConnectionError as exc:
        raise HTTPException(503, str(exc)) from exc
