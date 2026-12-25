"""Map services shared by the campus and firm maps: directions, place search and nearby firms.

Every lookup has a fallback source. The start point of a route comes in the request body and is never stored or logged.
"""
from __future__ import annotations

import asyncio
import json
import math
import time

import httpx
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from .campus_map import DIR as LOCATIONS, NOMINATIM, UA, _distance
from .text import clean

router = APIRouter(prefix="/api/geo")

FOSSGIS = "https://routing.openstreetmap.de"
# Public OSRM servers, tried in order. The demo server only knows car roads.
SERVERS = {"car": (f"{FOSSGIS}/routed-car", "https://router.project-osrm.org"),
           "foot": (f"{FOSSGIS}/routed-foot",), "bike": (f"{FOSSGIS}/routed-bike",)}
PHOTON = "https://photon.komoot.io/api/"

TURN = {"left": "sola dön", "right": "sağa dön", "slight left": "hafif sola dön", "slight right": "hafif sağa dön",
        "sharp left": "keskin sola dön", "sharp right": "keskin sağa dön", "straight": "düz devam et", "uturn": "geri dön"}
SIDE = {"left": "soldan", "slight left": "soldan", "sharp left": "soldan", "right": "sağdan", "slight right": "sağdan",
        "sharp right": "sağdan"}
SKIPPED = {"new name", "notification", "exit roundabout", "exit rotary"}


class Point(BaseModel):
    lat: float = Field(ge=-85, le=85)
    lon: float = Field(ge=-180, le=180)


class RouteIn(BaseModel):
    start: Point
    end: Point
    mode: str = "car"


class SearchIn(BaseModel):
    q: str = Field(min_length=3, max_length=120)
    near: Point | None = None


def _instruction(step: dict) -> str:
    m, road = step.get("maneuver") or {}, (step.get("name") or step.get("ref") or "").strip()
    kind, turn = m.get("type", ""), m.get("modifier", "")
    tail = f": {road}" if road else ""
    if kind == "depart":
        return f"Yola çık{tail}"
    if kind == "arrive":
        return "Varış noktası" + {"left": ", solunda", "right": ", sağında"}.get(turn, "")
    if kind in ("roundabout", "rotary", "roundabout turn"):
        return (f"Göbekten {m['exit']}. çıkış" if m.get("exit") else "Göbeğe gir") + tail
    if kind == "merge":
        return f"Yola katıl{tail}"
    if kind == "on ramp":
        return f"Bağlantı yoluna {SIDE.get(turn, 'düz')} gir{tail}"
    if kind == "off ramp":
        return f"{SIDE.get(turn, 'düz').capitalize()} çıkışa gir{tail}"
    if kind == "fork":
        return f"Ayrımda {SIDE.get(turn, 'düz')} devam et{tail}"
    text = TURN.get(turn, "devam et")
    return text[0].upper() + text[1:] + tail


def _route(r: dict) -> dict:
    steps: list[dict] = []
    for step in (s for leg in r.get("legs", []) for s in leg.get("steps", [])):
        m = step.get("maneuver") or {}
        kind, meters = m.get("type", ""), round(step.get("distance") or 0)
        if kind in SKIPPED:
            if steps:  # the skipped step's distance goes to the previous one so the total still adds up
                steps[-1]["meters"] += meters
            continue
        steps.append({"text": _instruction(step), "meters": meters, "point": m.get("location"),
                      "turn": kind if kind in ("depart", "arrive", "roundabout", "rotary") else m.get("modifier", "")})
    via = ", ".join(dict.fromkeys(p for leg in r.get("legs", []) for p in (leg.get("summary") or "").split(", ") if p))
    return {"meters": round(r["distance"]), "seconds": round(r["duration"]), "line": r["geometry"]["coordinates"], "via": via, "steps": steps}


@router.post("/route")
async def route(body: RouteIn):
    """Fastest route and its alternatives."""
    if body.mode not in SERVERS:
        raise HTTPException(422, "Yol türü geçersiz.")
    a, b = body.start, body.end
    path = f"/route/v1/driving/{a.lon:.6f},{a.lat:.6f};{b.lon:.6f},{b.lat:.6f}"
    params = {"overview": "full", "geometries": "geojson", "steps": "true", "alternatives": "true"}
    no_road = False
    async with httpx.AsyncClient(timeout=httpx.Timeout(12, connect=5), headers=UA) as client:
        for server in SERVERS[body.mode]:
            try:
                r = await client.get(server + path, params=params)
                data = r.json()
                if data.get("code") == "Ok" and data.get("routes"):
                    return {"routes": [_route(x) for x in data["routes"][:3]]}
                no_road = no_road or data.get("code") in ("NoRoute", "NoSegment")
            except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
                continue
    if no_road:
        raise HTTPException(404, "Bu iki nokta arasında yol bulunamadı.")
    raise HTTPException(503, "Yol şu an hesaplanamadı.")


@router.post("/search")
async def search(body: SearchIn):
    """Start point search: Nominatim first, Photon when it fails or finds nothing. Both use OpenStreetMap data."""
    q, near, failed = body.q.strip(), body.near, 0
    rows: list[dict] = []
    async with httpx.AsyncClient(timeout=httpx.Timeout(10, connect=5), headers=UA) as client:
        try:
            params = {"q": q, "format": "jsonv2", "limit": 6, "accept-language": "tr"}
            if near:  # preference only, results outside the box are kept
                params["viewbox"] = f"{near.lon - 1},{near.lat + 1},{near.lon + 1},{near.lat - 1}"
            r = await client.get(NOMINATIM, params=params)
            r.raise_for_status()
            for x in r.json():
                name, _, rest = (x.get("display_name") or "").partition(", ")
                rest = ", ".join(p for p in rest.split(", ") if p != "Türkiye" and not p.isdigit() and not p.endswith(" Bölgesi"))
                rows.append({"name": clean(name), "note": clean(rest), "lat": float(x["lat"]), "lon": float(x["lon"])})
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
            failed += 1
        if not rows:
            try:
                r = await client.get(PHOTON, params={"q": q, "limit": 6, **({"lat": near.lat, "lon": near.lon} if near else {})})
                r.raise_for_status()
                for x in r.json().get("features") or []:
                    p, (lon, lat) = x.get("properties") or {}, x["geometry"]["coordinates"][:2]
                    name = p.get("name") or " ".join(str(v) for v in (p.get("street"), p.get("housenumber")) if v)
                    note = ", ".join(dict.fromkeys(v for v in (p.get("street"), p.get("district"), p.get("city"), p.get("state")) if v and v != name))
                    if name:
                        rows.append({"name": clean(name), "note": clean(note), "lat": float(lat), "lon": float(lon)})
            except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
                failed += 1
    if failed == 2:
        raise HTTPException(503, "Yer araması şu an çalışmıyor. Haritada tıklayarak da seçebilirsin.")
    seen: set[tuple] = set()
    places = [x for x in rows if x["name"] and (x["name"], x["note"]) not in seen and not seen.add((x["name"], x["note"]))]
    return {"places": places}


_known: dict = {"at": 0.0, "rows": []}


def _known_firms() -> list[dict]:
    """Firms whose location is already saved on this computer (location records and firm facts); remembered for a minute."""
    if time.time() - _known["at"] < 60:
        return _known["rows"]
    from . import firm_facts, firms
    rows = []
    for fid, g in firms._groups().items():
        point = None
        try:
            data = (json.loads((LOCATIONS / f"firm-{fid}.json").read_text(encoding="utf-8")) or {}).get("data") or {}
            point = (float(data["lat"]), float(data["lon"]))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            try:
                saved = json.loads(firm_facts._fact_path(fid).read_text(encoding="utf-8"))
                coords = ((saved.get("data") or saved).get("identity") or {}).get("coords")
                point = (float(coords[0]), float(coords[1]))
            except (OSError, ValueError, KeyError, TypeError, AttributeError, IndexError):
                continue
        if all(math.isfinite(v) for v in point):
            rows.append({"id": fid, "name": g["name"], "lat": point[0], "lon": point[1]})
    _known.update(at=time.time(), rows=rows)
    return rows


@router.get("/firms")
async def nearby_firms(lat: float = Query(ge=-85, le=85), lon: float = Query(ge=-180, le=180), skip: str = "", km: float = Query(25, gt=0, le=100)):
    """Known firms around a point. Makes no new address lookup."""
    rows = await asyncio.to_thread(_known_firms)
    out = [{**x, "distance": _distance((lat, lon), (x["lat"], x["lon"]))} for x in rows if x["id"] != skip]
    return {"firms": sorted((x for x in out if x["distance"] <= km * 1000), key=lambda x: x["distance"])[:80]}
