"""URAP rank of a university and the approximate rank of an academic among researchers in Turkey (OpenAlex)."""
from __future__ import annotations

import asyncio
import hashlib
import io
import json
import re
from collections import Counter
from urllib.parse import urljoin

import httpx

from . import shared_cache
from .advisors import _OPENALEX_GATE, _tokens
from .config import OPENALEX_PARAMS, ROOT, USER_AGENT
from .reading import OPENALEX
from .text import fold, name_score

URAP_HOME = "https://newtr.urapcenter.org/"
URAP_PATH = ROOT / "data" / "extra" / "urap.json"
SCORES = ["Makale", "Atıf", "Bilimsel doküman", "Doktora", "Öğretim üyesi / öğrenci", "Uluslararası iş birliği", "Yurt içi iş birliği", "TÜBİTAK proje"]


# ------------------------------------------------------------------ URAP
def _seed() -> dict:
    return json.loads((ROOT / "app/criteria/urap.json").read_text(encoding="utf-8"))


def _pdf_rows(raw: bytes) -> list[list]:
    """The general table: rank, university, city and nine scores. [] unless the ranks run 1..n without a gap and the
    eight scores of every row add up to its total, so a badly read table never replaces a good one."""
    from pypdf import PdfReader
    text = " ".join("\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(raw)).pages).split())
    general = [m.end() for m in re.finditer(r"Genel Sıralaması", text)]
    number = r"\d+(?:\.\d{3})*,\d{2}"
    best: list[list] = []
    for start in general:
        rows = []
        for m in re.finditer(rf"(\d{{1,3}}) (\D+?) (\S+)((?: {number}){{9}})(?= |$)", text[start:]):
            if int(m[1]) != len(rows) + 1:
                break
            nums = [float(x.replace(".", "").replace(",", ".")) for x in m[4].split()]
            if abs(sum(nums[:8]) - nums[8]) > .1:
                return []
            rows.append([int(m[1]), m[2].strip(), m[3], *nums])
        best = max(best, rows, key=len)
    return best if len(best) >= 150 else []


async def urap_table(refresh: bool = False) -> dict:
    saved = await shared_cache.read_record(URAP_PATH, refresh)
    if saved:
        return saved
    if not refresh:
        return _seed()  # shipped edition, with the date it was read
    old = await shared_cache.read_record(URAP_PATH) or _seed()
    try:
        async with httpx.AsyncClient(timeout=40, headers={"User-Agent": USER_AGENT}, follow_redirects=True) as client:
            page = await client.get(URAP_HOME)
            page.raise_for_status()
            links = re.findall(r'<a[^>]+href="([^"]+\.pdf)"[^>]*>(.*?)</a>', page.text, re.S | re.I)
            hit = next(((urljoin(URAP_HOME, href), m[0]) for href, label in links
                        if "turkiye ozel siralamasi" in fold(re.sub(r"<[^>]+>", " ", label)) and (m := re.search(r"20\d\d-20\d\d", label))), None)
            if not hit:
                return {**old, "error": "URAP sayfasında sıralama belgesi bulunamadı; kayıtlı sürüm gösteriliyor."}
            if hit[1] == old["edition"]:
                return await asyncio.to_thread(shared_cache.save_record, URAP_PATH, old)
            pdf = await client.get(hit[0])
            pdf.raise_for_status()
        rows = await asyncio.wait_for(asyncio.to_thread(_pdf_rows, pdf.content), 60)
    except Exception as exc:  # noqa: BLE001 - the saved edition stays
        return {**old, "error": f"URAP'a ulaşılamadı ({type(exc).__name__}); kayıtlı sürüm gösteriliyor."}
    if not rows:
        return {**old, "error": f"URAP {hit[1]} yayımlandı ama tablosu okunamadı; {old['edition']} gösteriliyor.", "newer": hit[0]}
    return await asyncio.to_thread(shared_cache.save_record, URAP_PATH, {"edition": hit[1], "published": "", "url": hit[0], "rows": rows})


async def urap(name: str, refresh: bool = False) -> dict:
    from .compare import uni_key
    d = await urap_table(refresh)
    rows = {fold(r[1]): r for r in d["rows"]}
    out = {k: d.get(k) for k in ("edition", "published", "url", "checked_at", "error", "newer")} | {"total": len(rows), "row": None}
    row = rows.get(uni_key(rows, name))
    if row:
        city = [r for r in d["rows"] if fold(r[2]) == fold(row[2])]
        parts = [{"label": label, "score": row[3 + i], "rank": 1 + sum(r[3 + i] > row[3 + i] for r in d["rows"]),
                  "best": max(r[3 + i] for r in d["rows"])} for i, label in enumerate(SCORES)]
        out["row"] = {"rank": row[0], "score": row[11], "city": row[2], "city_rank": 1 + sum(r[0] < row[0] for r in city), "city_total": len(city), "parts": parts}
    return out


# ------------------------------------------------------------------ academic
async def oa_get(client: httpx.AsyncClient, path: str, **params) -> dict:
    async with _OPENALEX_GATE:
        r = await client.get(OPENALEX + path, params=OPENALEX_PARAMS | params)
    r.raise_for_status()
    return r.json()


_AUTHOR = "id,display_name,display_name_alternatives,orcid,works_count,cited_by_count,summary_stats,topics,last_known_institutions"


def _named(name: str, author: dict) -> float:
    return max(name_score(name, n) for n in [author.get("display_name") or "", *(author.get("display_name_alternatives") or [])])


async def _author(client, name: str, orcid: str, institution: str) -> dict | None:
    """The OpenAlex author by ORCID; without one only a single author with the same name at the same university."""
    if m := re.search(r"\d{4}-\d{4}-\d{4}-\d{3}[\dX]", orcid or ""):
        try:
            a = await oa_get(client, f"/authors/orcid:{m[0]}", select=_AUTHOR)
            if _named(name, a) >= .6:
                return a
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code != 404:
                raise
    found = (await oa_get(client, "/authors", search=name, filter="last_known_institutions.country_code:TR", per_page=25, select=_AUTHOR)).get("results") or []
    want = _tokens(institution.split("/")[0])
    same = [a for a in found if _named(name, a) >= .95 and want and any(
        _tokens(i.get("display_name") or "") == want for i in a.get("last_known_institutions") or [])]
    return same[0] if len(same) == 1 else None


async def person_rank(profile: dict, get_llm, refresh: bool = False) -> dict:
    name, orcid, institution = profile.get("name") or "", profile.get("orcid") or "", profile.get("institution") or ""
    key = hashlib.sha1((orcid or f"{fold(name)}|{fold(institution)}").encode()).hexdigest()[:16]
    path = ROOT / "data" / "extra" / f"rank-{key}.json"
    if saved := await shared_cache.read_record(path, refresh):
        return saved
    try:
        async with httpx.AsyncClient(timeout=30, headers={"User-Agent": USER_AGENT}) as client:
            author = await _author(client, name, orcid, institution)
            if not author:
                return {"rows": [], "error": "OpenAlex'te bu akademisyenle kesin eşleşen bir kayıt bulunamadı."}
            h, cites = int((author.get("summary_stats") or {}).get("h_index") or 0), int(author.get("cited_by_count") or 0)
            topics, fields, labels = author.get("topics") or [], Counter(), {}
            for t in topics:
                sub = t.get("subfield") or {}
                if sub.get("id"):
                    sid = str(sub["id"]).rsplit("/", 1)[-1]
                    fields[sid] += int(t.get("count") or 0)
                    labels[sid] = sub.get("display_name") or ""
            scopes = [("Alan", labels[k], f"topics.subfield.id:{k}") for k, _ in fields.most_common(1)]
            scopes += [("Konu", t["display_name"], f"topics.id:{t['id'].rsplit('/', 1)[-1]}")
                       for t in sorted(topics, key=lambda t: -(t.get("count") or 0))[:2]]
            if not h or not scopes:
                return {"rows": [], "error": "Sıralama için yeterli atıf kaydı yok."}

            async def count(scope: str, extra: str = "") -> int:
                d = await oa_get(client, "/authors", filter=f"last_known_institutions.country_code:TR,{scope}{extra}", per_page=1, select="id")
                return int(d["meta"]["count"])

            async def one(kind: str, label: str, scope: str) -> dict:
                total, by_h, by_c = await asyncio.gather(count(scope), count(scope, f",summary_stats.h_index:>{h}"), count(scope, f",cited_by_count:>{cites}"))
                return {"kind": kind, "label": label, "total": max(total, by_h + 1, by_c + 1), "h_rank": by_h + 1, "cites_rank": by_c + 1}

            rows = list(await asyncio.gather(*(one(*s) for s in scopes)))
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        old = await shared_cache.read_record(path)
        message = f"OpenAlex'e ulaşılamadı ({type(exc).__name__})."
        return {**old, "error": message + " Kayıtlı sonuç gösteriliyor."} if old else {"rows": [], "error": message}
    try:  # Turkish field names are a convenience; the English ones stay without a model
        llm = await get_llm()
        tr = (await llm.json("Bu akademik alan ve konu adlarını sırasını bozmadan kısa, yerleşik Türkçe karşılıklarına çevir:\n" + "\n".join(r["label"] for r in rows),
                             {"type": "object", "required": ["tr"], "properties": {"tr": {"type": "array", "items": {"type": "string"}}}}, timeout=20, fast=True) or {}).get("tr") or []
        if len(tr) == len(rows):
            for r, label in zip(rows, tr):
                r["tr"] = str(label)[:120]
    except Exception:  # noqa: BLE001
        pass
    return await asyncio.to_thread(shared_cache.save_record, path, {
        "rows": rows, "h_index": h, "citations": cites, "works": author.get("works_count"), "url": author["id"],
        "matched_by": "ORCID" if orcid and orcid[-19:] in str(author.get("orcid") or "") else "ad ve üniversite"})
