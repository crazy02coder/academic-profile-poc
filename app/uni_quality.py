"""YÖKAK indicator tables of a university that cover the whole institution: works of the last five full years (OpenAlex)."""
from __future__ import annotations

import asyncio
import time

import httpx

from . import shared_cache
from .advisors import _institution
from .config import ROOT, USER_AGENT
from .rankings import oa_get


async def _research(uni: dict) -> dict | None:
    """Works of the last five full years. None when OpenAlex has no record of the university."""
    now = time.localtime().tm_year
    async with httpx.AsyncClient(timeout=40, headers={"User-Agent": USER_AGENT}) as client:
        inst = await _institution(client, uni)
        if not inst:
            return None
        base = f"authorships.institutions.lineage:{inst['id']},publication_year:{now - 5}-{now - 1}"

        async def group(field: str, extra: str = "") -> list[dict]:
            return (await oa_get(client, "/works", filter=base + extra, group_by=field)).get("group_by") or []

        years, abroad, top, countries, partners, access, sdg = await asyncio.gather(
            group("publication_year"), group("publication_year", ",countries_distinct_count:>1"),
            group("publication_year", ",citation_normalized_percentile.is_in_top_10_percent:true"),
            group("authorships.countries", ",countries_distinct_count:>1"), group("authorships.institutions.lineage"),
            group("open_access.is_oa"), group("sustainable_development_goals.id"))
    by = lambda rows: {str(g["key"]): g["count"] for g in rows}
    a, b, c = by(years), by(abroad), by(top)
    pick = lambda rows, skip, n: [[g["key_display_name"], g["count"]] for g in rows
                                  if str(g["key"]).rsplit("/", 1)[-1] not in (skip, "unknown") and g.get("key_display_name")][:n]
    return {"id": inst["id"], "name": inst["name"], "years": [[y, a.get(str(y), 0), b.get(str(y), 0), c.get(str(y), 0)] for y in range(now - 5, now)],
            "countries": pick(countries, "TR", 8), "partners": pick(partners, inst["id"], 8),
            "open": next((g["count"] for g in access if str(g["key"]) in ("1", "true", "True")), 0),
            "sdg": sorted(([int(str(g["key"]).rsplit("/", 1)[-1]), g["count"]] for g in sdg if str(g["key"]).rsplit("/", 1)[-1].isdigit()), key=lambda x: -x[1])}


async def indicators(uni: dict, refresh: bool = False) -> dict:
    path = ROOT / "data" / "extra" / f"yokak-{uni['id']}.json"
    saved = await shared_cache.read_record(path, refresh)
    if saved is None:
        try:
            saved = await asyncio.to_thread(shared_cache.save_record, path, {"research": await _research(uni)})
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            old = await shared_cache.read_record(path) or {}
            return {"research": old.get("research"), "checked_at": old.get("checked_at"),
                    "error": f"OpenAlex'e ulaşılamadı ({type(exc).__name__})." + (" Kayıtlı tablo gösteriliyor." if old.get("research") else "")}
    return {"research": saved.get("research"), "checked_at": saved["checked_at"], "error": ""}
