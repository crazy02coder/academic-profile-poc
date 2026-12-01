"""Firma künyesi (Vikipedi şirket bilgi kutusu + Wikidata + yerel Ar-Ge listesi) ve firma asistanı.

Vikipedi sayfası yalnız başlığı firma adıyla başlıyor ve şirket bilgi kutusu taşıyorsa kabul edilir;
aynı adlı kişi/yer sayfaları firmaya bağlanmaz. Bulunamayan alan boş kalır, tahmin edilmez.
"""
from __future__ import annotations
from .config import KEEP

import asyncio
import json
import re
import time

import httpx

from . import firms, yokdir
from .text import fold
from .uni_facts import WIKI_UA, _claims, _count, _infobox, _pick

TTL = KEEP  
VERSION = 3
COMPANY_BOX = r"\{\{\s*(?:Şirket bilgi kutusu|Bilgi kutusu şirket|Infobox company|Kuruluş bilgi kutusu)"
CURRENCY = {"Q172872": "TL", "Q4917": "USD", "Q4916": "EUR"}
_LOCKS: dict[str, asyncio.Lock] = {}


async def _wiki_page(client, name: str) -> tuple[dict, str, str]:
    api = "https://tr.wikipedia.org/w/api.php"
    base = {"action": "query", "prop": "revisions|pageprops", "rvprop": "content", "rvslots": "main",
            "format": "json", "redirects": 1}
    titles = [name, f"{name} (şirket)"]
    s = await client.get(api, params={"action": "query", "list": "search", "srsearch": f"{name} şirket",
                                      "srlimit": 3, "format": "json"})
    titles += [h["title"] for h in s.json().get("query", {}).get("search", [])]
    seen = set()
    for title in titles:
        if title in seen or not fold(title).startswith(fold(name)):
            continue
        seen.add(title)
        r = await client.get(api, params={**base, "titles": title})
        page = next(iter(r.json().get("query", {}).get("pages", {}).values()), {})
        text = (page.get("revisions") or [{}])[0].get("slots", {}).get("main", {}).get("*", "")
        box = _infobox(text, COMPANY_BOX)
        if box:
            return box, page.get("title", ""), page.get("pageprops", {}).get("wikibase_item", "")
    return {}, "", ""


async def _wikidata(client, qid: str) -> dict:
    if not qid:
        return {}
    r = await client.get("https://www.wikidata.org/w/api.php", params={
        "action": "wbgetentities", "ids": qid, "props": "claims", "format": "json"})
    e = r.json().get("entities", {}).get(qid, {})
    out, labels = {}, set()
    if c := _claims(e, "P571"):
        out["founded"] = c[0]["mainsnak"]["datavalue"]["value"]["time"][1:5]

    def latest(prop):
        rows = []
        for c in _claims(e, prop):
            when = (c.get("qualifiers", {}).get("P585") or [{}])[0].get("datavalue", {}).get("value", {}).get("time", "")
            rows.append((when, c["mainsnak"]["datavalue"]["value"]))
        return max(rows, key=lambda x: x[0]) if rows else None

    if emp := latest("P1128"):
        out["employees"] = {"value": int(float(emp[1]["amount"])), "year": emp[0][1:5]}
    if rev := latest("P2139"):
        unit = rev[1].get("unit", "").rsplit("/", 1)[-1]
        out["revenue"] = {"value": float(rev[1]["amount"]), "currency": CURRENCY.get(unit, ""), "year": rev[0][1:5]}
    if c := _claims(e, "P856"):
        out["website"] = c[0]["mainsnak"]["datavalue"]["value"]
    hq = [c["mainsnak"]["datavalue"]["value"]["id"] for c in _claims(e, "P159")[:1]]
    industry = [c["mainsnak"]["datavalue"]["value"]["id"] for c in _claims(e, "P452")[:3]]
    labels |= set(hq) | set(industry)
    if labels:
        lr = await client.get("https://www.wikidata.org/w/api.php", params={
            "action": "wbgetentities", "ids": "|".join(labels), "props": "labels", "languages": "tr|en", "format": "json"})
        names = {k: (v.get("labels", {}).get("tr") or v.get("labels", {}).get("en") or {}).get("value", "")
                 for k, v in lr.json().get("entities", {}).items()}
        if hq:
            out["hq"] = names.get(hq[0], "")
        out["industry"] = ", ".join(n for n in (names.get(i, "") for i in industry) if n)
    return {k: v for k, v in out.items() if v}


def _local(fid: str) -> dict | None:
    g = firms._groups().get(fid)
    if not g:
        return None
    pub = firms._public(fid, g)
    cached = firms._cached(fid) or {}
    rows = cached.get("rows") or []
    return {"name": pub["name"], "sectors": pub["sectors"], "cities": pub["cities"], "kinds": pub["kinds"],
            "website": pub.get("website", ""), "countries": pub.get("countries", []),
            "catalog_names": pub.get("catalog_names", []), "aliases": pub.get("aliases", []),
            "centers": len(pub["centers"]), "areas": [t["name"] for t in (pub.get("areas") or {}).get("tags", [])[:6]],
            "academics": len({r.get("name") for r in rows if r.get("name")}), "papers": len(rows),
            "universities": len({r.get("institution") for r in rows if r.get("institution")})}


async def facts(fid: str, refresh: bool = False) -> dict | None:
    local = _local(fid)
    if not local:
        return None
    key = f"firmfacts-{fid}"
    cached = None if refresh else yokdir._load(key, TTL)
    if cached and cached.get("v") == VERSION:
        return {**cached, "local": local}
    async with _LOCKS.setdefault(fid, asyncio.Lock()):
        out = {"v": VERSION, "id": fid, "identity": {}, "sources": [], "errors": []}
        try:
            async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers={"User-Agent": WIKI_UA}) as client:
                box, title, qid = await _wiki_page(client, local["name"])
                wd = await _wikidata(client, qid)
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            box, title, wd = {}, "", {}
            out["errors"].append(f"Vikipedi/Wikidata: {type(exc).__name__}")
        year = re.search(r"\b(1[89]\d{2}|20\d{2})\b", _pick(box, "kurulus", "kurulus tarihi"))
        employees = _count(_pick(box, "calisan", "calisan sayisi", "personel")) or wd.get("employees")
        revenue_text = _pick(box, "gelir", "ciro", "satis", "net gelir", "hasilat")
        ident = {
            "founded": year.group(1) if year else wd.get("founded", ""),
            "hq": _pick(box, "merkez", "genel merkez") or wd.get("hq", ""),
            "founder": _pick(box, "kurucu", "kurucular"),
            "people": _pick(box, "kilit kisiler", "onemli kisiler"),
            "industry": next((v for v in (_pick(box, "endustri", "sektor", "faaliyet alani"), wd.get("industry", ""))
                              if v and "listesi" not in fold(v) and "list of" not in fold(v)), ""),
            "products": _pick(box, "urunler", "urun", "hizmetler"),
            "owner": _pick(box, "sahibi", "ana sirket", "ortaklar"),
            "type": _pick(box, "tur", "sirket turu"),
            "employees": employees,
            "revenue": {"text": revenue_text} if revenue_text else wd.get("revenue"),
            "website": wd.get("website", ""),
            "wikipedia": f"https://tr.wikipedia.org/wiki/{title.replace(' ', '_')}" if title else "",
        }
        out["identity"] = {k: v for k, v in ident.items() if v}
        out["sources"] = [s for s, ok in (("Vikipedi", bool(box)), ("Wikidata", bool(wd))) if ok]
        out["checked_at"] = time.time()
        if not out["errors"]:
            yokdir._save(key, out)
    return {**out, "local": local}


# ------------------------------------------------------------------ firma asistanı


async def answer(fid: str, llm, question: str, messages: list[dict]) -> dict:
    """Her soru doğrudan Gemini'ye (Google aramasıyla) gider; firmanın kayıtlı verisi gönderilmez (bkz. gemini_ask)."""
    from . import gemini_ask
    local = _local(fid)
    if not local:
        return {"answer": "Firma resmî listede bulunamadı.", "ok": False}
    try:
        country = ", ".join(local.get("countries") or ["Türkiye"])
        got = await gemini_ask.ask(question, f"Firma: {local['name']} ({country})", messages)
    except RuntimeError as exc:
        return {"answer": str(exc), "ok": False}
    except Exception:  # noqa: BLE001
        return {"answer": "Gemini şu anda yanıt vermiyor. Biraz sonra yeniden deneyin.", "ok": False}
    sources = "".join(f"\n• {x['title']}" for x in got["sources"])
    return {"answer": got["answer"] + (f"\n\nKaynaklar:{sources}" if sources else ""), "ok": True, "sources": got["sources"]}
