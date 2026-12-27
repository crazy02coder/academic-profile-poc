"""OpenAlex keeps some people under two or more author ids. This module finds the other ids and adds their works.

A name is never enough. Another author record is taken only when one of these holds:
  - it carries the person's own ORCID (the one YÖK or the university gave);
  - it holds works that the person lists on YÖK or on that ORCID page (two works, or one work and the same university);
  - it has the same full name, the same university, and shares at least two co-authors with the person's sure works.
A record with a different ORCID, or one that signs a paper together with the main record, is another person.
Works taken without the ORCID proof are also checked one by one: own list, own university, or a shared co-author.
"""
from __future__ import annotations

import asyncio

from .config import OPENALEX_PARAMS
from .text import doi_key, fold, name_score, name_tokens, title_key

MAX_CANDIDATES = 5
MAX_WORKS = 400  # a larger record is a mix of many people of one name
_NOISE = set("universitesi universite university univ of the ve and vakif foundation tc t c".split())
_WORDS = {"technical": "teknik", "technology": "teknoloji", "science": "bilim", "sciences": "bilimleri", "health": "saglik"}


def _short(url: str) -> str:
    return (url or "").rsplit("/", 1)[-1]


def _school(name: str) -> frozenset:
    return frozenset(_WORDS.get(w, w) for w in fold(name or "").split() if w not in _NOISE)


def _own_orcid(profile) -> str:
    """The ORCID given by YÖK, the university or the user; not one that came with an author record chosen by name."""
    orcid = str(profile.links.get("orcid") or "").upper()
    good = {"yok", "university", "institution", "user"}
    if orcid and any(o["field"] == "orcid" and o["source"] in good and str(o["value"]).upper() == orcid for o in profile.observations):
        return orcid
    saved = (getattr(profile, "verification", None) or {}).get("orcid") or {}
    return orcid if orcid and set(saved.get("sources") or []) & good and str(saved.get("value") or "").upper() in ("", orcid) else ""


def _person(name: str) -> tuple[str, str] | None:
    words = fold(name or "").split()
    return (words[-1], words[0][0]) if len(words) > 1 else None


def _keys(row: dict) -> set[str]:
    title = title_key(row.get("title") or "")
    return {k for k in (row.get("doi") or "", title if len(title) >= 25 else "") if k}


def _sources(row: dict) -> set[str]:
    return set(row.get("sources") or []) | {row.get("source")}


async def split_author_works(records: list[dict], profile, meta: dict | None, log, known: list[dict] = ()) -> list[dict]:
    """Works found under the person's other OpenAlex ids. `known`: publications already saved for this person."""
    from .sources import OPENALEX, OPENALEX_SELECT, _client, _openalex_record
    name = profile.name or profile.query_name
    words = name_tokens(name)
    if len(words) < 2:
        return []
    main, orcid = str((meta or {}).get("id") or ""), _own_orcid(profile)
    rows = [*records, *known]
    listed = {"yok"} | ({"orcid"} if orcid else set())
    own = set().union(*(_keys(r) for r in rows if _sources(r) & listed), set())
    # Co-authors are read from the person's own list; the main record joins them only when the ORCID proves it.
    sure = [r for r in rows if _sources(r) & (listed | ({"openalex"} if orcid else set())) or _keys(r) & own]
    mates = {p for r in sure for a in r.get("authors") or [] if name_score(name, a) < 0.75 and (p := _person(a))}
    if not own and not orcid:
        return []
    school = _school(profile.get("institution", "") or "")

    def same_school(text: str) -> bool:
        seen = _school(text)
        return bool(school) and "univers" in fold(text) and (seen == school or (len(school) > 1 and school <= seen))

    out, merged = [], []
    async with _client() as client:
        r = await client.get(f"{OPENALEX}/authors", params={
            "search": name, "per-page": 25, "select": "id,orcid,display_name,works_count,affiliations", **OPENALEX_PARAMS})
        found = r.json().get("results") or [] if r.status_code == 200 else []
        if orcid:
            r = await client.get(f"{OPENALEX}/authors", params={"filter": f"orcid:{orcid}", "per-page": 10, **OPENALEX_PARAMS})
            found = [*(r.json().get("results") or [] if r.status_code == 200 else []), *found]
        cands = {}
        for a in found:
            aid, theirs = _short(a.get("id")), _short(a.get("orcid")).upper()
            if aid == main or aid in cands or not 0 < (a.get("works_count") or 0) <= MAX_WORKS:
                continue
            if theirs and orcid and theirs != orcid:
                continue  # another ORCID: another person
            if not (theirs and theirs == orcid) and name_score(name, a.get("display_name") or "") < 0.75:
                continue
            cands[aid] = a
        at_school = lambda a: any(same_school((x.get("institution") or {}).get("display_name") or "") for x in a.get("affiliations") or [])  # noqa: E731
        order = sorted(cands.items(), key=lambda x: (_short(x[1].get("orcid")).upper() != orcid or not orcid, not at_school(x[1]),
                                                     -name_score(name, x[1].get("display_name") or "")))[:MAX_CANDIDATES]

        async def works(aid: str) -> list[dict]:
            got, page = [], 1
            while len(got) < MAX_WORKS:
                r = await client.get(f"{OPENALEX}/works", params={"filter": f"author.id:{aid}", "per-page": 200, "page": page,
                                                                 "select": OPENALEX_SELECT, **OPENALEX_PARAMS})
                part = r.json().get("results") or [] if r.status_code == 200 else []
                got += part
                page += 1
                if len(part) < 200:
                    break
            return got

        lists = await asyncio.gather(*(works(aid) for aid, _ in order), return_exceptions=True)
        for (aid, a), rows in zip(order, lists):
            if isinstance(rows, BaseException) or not rows:
                continue
            ids = [{_short((x.get("author") or {}).get("id")) for x in w.get("authorships") or []} for w in rows]
            if main and any(main in s for s in ids):
                continue  # both records sign one paper: two people
            proven = bool(orcid) and _short(a.get("orcid")).upper() == orcid
            is_self = lambda s, aid=aid: _short((s.get("author") or {}).get("id")) == aid  # noqa: E731
            made = []
            for w in rows:
                me = next((s for s in w.get("authorships") or [] if is_self(s)), {})
                there = [i.get("display_name") or "" for i in me.get("institutions") or []] + list(me.get("raw_affiliation_strings") or [])
                with_ = {p for s in w.get("authorships") or [] if not is_self(s) and (p := _person((s.get("author") or {}).get("display_name") or ""))}
                keys = {k for k in (doi_key(w.get("doi") or ""), title_key(w.get("display_name") or "")) if k}
                made.append((w, bool(keys & own), any(same_school(t) for t in there), with_ & mates))
            hits = sum(1 for _, mine, _, _ in made if mine)
            here = at_school(a) or any(s for _, _, s, _ in made)
            full = set(name_tokens(a.get("display_name") or "")) == set(words)
            shared = set().union(*(m for *_, m in made))
            if not (proven or hits >= 2 or (hits and here) or (full and here and len(shared) >= 2)):
                continue
            take = [w for w, mine, s, m in made if proven or mine or s or m]
            out += [_openalex_record(w, is_self) for w in take]
            merged.append({"id": aid, "name": a.get("display_name"), "works": len(take), "left_out": len(rows) - len(take),
                           "why": "orcid" if proven else "own list" if hits else "university and co-authors"})
    if merged:
        if meta is not None:
            meta["merged"] = merged
        await log("publications", "running", f"OpenAlex: kişinin bölünmüş {len(merged)} kaydı kimliği doğrulanarak birleştirildi, "
                                             f"{len(out)} eser eklendi.")
    return out
