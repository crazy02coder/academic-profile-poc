"""Journal suggestions for one article: journals that published the most similar work in the last years.

Similar work comes from OpenAlex (Crossref when it does not answer), the quartile from the local SJR lists. This is a list
of candidates by topic; it says nothing about the chance of acceptance.
"""
from __future__ import annotations

import asyncio
import hashlib
import re
from collections import defaultdict
from datetime import date

import httpx

from . import quartiles, shared_cache
from .advisors import _any_word, _plain
from .config import ROOT, USER_AGENT
from .rankings import oa_get
from .text import doi_key, fold

YEARS = 5
TOP = 20


async def _queries(title: str, abstract: str, keywords: list[str], get_llm) -> list[str]:
    """One narrow and one broad English query; without a model the title words."""
    try:
        llm = await get_llm()
        d = await llm.json(
            "Find journals for this article. Write two English search queries for its topic, plain words without operators: "
            "narrow (3-4 words, the exact problem and method) and broad (2-3 words, the research area).\n"
            f"Title: {title}\nKeywords: {', '.join(keywords[:12])}\nAbstract: {abstract[:2500]}",
            {"type": "object", "required": ["narrow", "broad"], "properties": {k: {"type": "string"} for k in ("narrow", "broad")}}, timeout=25, fast=True) or {}
        out = [q for k in ("narrow", "broad") if (q := _plain(str(d.get(k) or ""))[:120])]
        if out:
            return list(dict.fromkeys(out))
    except Exception:  # noqa: BLE001
        pass
    words = _plain(" ".join(keywords[:3]) if keywords else title)
    return [q for q in (_any_word(title), words[:120]) if q]


async def _openalex(queries: list[str], doi: str) -> list[dict]:
    span = f"type:article,publication_year:{date.today().year - YEARS}-{date.today().year}"
    async with httpx.AsyncClient(timeout=30, headers={"User-Agent": USER_AGENT}) as client:
        scopes = [(f"title_and_abstract.search:{q}", 1.0 if i == 0 else .6) for i, q in enumerate(queries)]
        if doi:
            try:
                work = await oa_get(client, f"/works/doi:{doi}", select="id,primary_topic")
                if topic := (work.get("primary_topic") or {}).get("id"):
                    scopes.append((f"primary_topic.id:{topic.rsplit('/', 1)[-1]}", .6))
            except httpx.HTTPStatusError:
                pass  # not in OpenAlex: the text queries are enough
        answers = await asyncio.gather(*(oa_get(client, "/works", filter=f"{scope},{span}", group_by="primary_location.source.id") for scope, _ in scopes),
                                       return_exceptions=True)
        if all(isinstance(a, BaseException) for a in answers):
            raise answers[0]
        score, hits = defaultdict(float), defaultdict(int)
        for (_, weight), a in zip(scopes, answers):
            groups = [] if isinstance(a, BaseException) else [g for g in a.get("group_by") or [] if re.search(r"/S\d+$", str(g.get("key")))]
            total = sum(g["count"] for g in groups) or 1
            for g in groups:
                sid = g["key"].rsplit("/", 1)[-1]
                score[sid] += weight * g["count"] / total
                hits[sid] = max(hits[sid], g["count"])
        best = sorted(score, key=score.get, reverse=True)[:50]
        if not best:
            return []
        rows = (await oa_get(client, "/sources", filter="openalex:" + "|".join(best), per_page=50,
                             select="id,display_name,issn_l,issn,type,is_oa,is_in_doaj,apc_usd,homepage_url,host_organization_name,country_code,works_count")).get("results") or []
    out = []
    for s in rows:
        if s.get("type") != "journal":
            continue  # conference series, repositories and book series
        sid = s["id"].rsplit("/", 1)[-1]
        # Very large journals lead every topic; a journal that is mostly about this topic gets up to twice the weight.
        focus = min(1.0, 20 * hits[sid] / max(1, s.get("works_count") or 1))
        out.append({"name": s["display_name"], "issn": s.get("issn") or [], "publisher": s.get("host_organization_name") or "", "country": s.get("country_code") or "",
                    "hits": hits[sid], "oa": bool(s.get("is_oa")), "doaj": bool(s.get("is_in_doaj")), "apc": s.get("apc_usd"), "url": s.get("homepage_url") or s["id"],
                    "score": score[sid] * (1 + focus)})
    return sorted(out, key=lambda x: -x["score"])[:TOP]


async def _crossref(queries: list[str]) -> list[dict]:
    async with httpx.AsyncClient(timeout=30, headers={"User-Agent": USER_AGENT}) as client:
        r = await client.get("https://api.crossref.org/works", params={
            "query.bibliographic": queries[0].replace(" OR ", " "), "filter": f"type:journal-article,from-pub-date:{date.today().year - YEARS}", "facet": "container-title:40", "rows": 0})
        r.raise_for_status()
    values = r.json()["message"]["facets"]["container-title"]["values"]
    return [{"name": name, "issn": [], "publisher": "", "country": "", "hits": None, "oa": None, "doaj": None, "apc": None, "url": "", "score": count}
            for name, count in values.items() if "conference" not in fold(name)][:TOP]


async def suggest(title: str, abstract: str, keywords: list[str], doi: str, venue: str, get_llm, refresh: bool = False) -> dict:
    doi = doi_key(doi)
    key = hashlib.sha1((doi or fold(title)).encode()).hexdigest()[:16]
    path = ROOT / "data" / "extra" / f"journals-{key}.json"
    if not (d := await shared_cache.read_record(path, refresh)):
        queries = await _queries(title, abstract, keywords, get_llm)
        if not queries:
            return {"items": [], "error": "Başlık arama için çok kısa."}
        source, note = "OpenAlex", ""
        try:
            items = await _openalex(queries, doi if not re.search(r"[|,]", doi) else "")
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            try:
                items, source = await _crossref(queries), "Crossref"
                note = f"OpenAlex yanıt vermedi ({type(exc).__name__}); liste Crossref'ten, erişim ve ücret bilgisi yok."
            except (httpx.HTTPError, ValueError, KeyError):
                if old := await shared_cache.read_record(path):
                    d = {**old, "error": "Kaynaklara ulaşılamadı; kayıtlı liste gösteriliyor."}
                else:
                    return {"items": [], "error": "OpenAlex ve Crossref'e ulaşılamadı. Biraz sonra yeniden deneyin."}
        if not d:
            d = {"items": items, "queries": queries, "source": source, "note": note}
            if items and source == "OpenAlex":  # the fallback list is not kept, so the next try asks OpenAlex again
                d = await asyncio.to_thread(shared_cache.save_record, path, d)
    # The quartile is added on reading: the SJR file may arrive or be updated after the list was saved.
    rows = [{"issn": x["issn"], "venue": x["name"], "year": date.today().year} for x in d["items"]]
    await asyncio.to_thread(quartiles.annotate, rows)
    return {**d, "items": [{**x, "quartile": r.get("quartile"), "own": bool(venue) and fold(venue) == fold(x["name"])} for x, r in zip(d["items"], rows)]}
