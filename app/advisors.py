"""Danışman bulucu. Üniversite seçiliyse o üniversitenin kayıtlı kadrosu; değilse konuda yayın yapan akademisyenler.

Sıralama OpenAlex yayınlarından; unvan ve yönetilen tez sayısı ilk adaylar için YÖK Akademik'in açık API'sinden (önbellekli).
"""
from __future__ import annotations
import asyncio
import hashlib
import json
import math
import re
import time
from collections import Counter
from datetime import date
import httpx
from .config import ROOT, OPENALEX_PARAMS
from .library_common import atomic_json, clean_title
from .llm import LLM
from .text import fold, name_score
from . import reading, yokdir, history

CACHE = ROOT / "data/cache/advisors"
YEARS = 5
_OPENALEX_GATE = asyncio.Semaphore(3)  # OpenAlex answers 429 to larger bursts
ADVISOR_TITLES = ("prof", "doç", "dr. öğr", "doktor öğretim")


def _cached(key: str, ttl: float):
    try:
        value = json.loads((CACHE / f"{key}.json").read_text())
        return value["v"] if time.time() - value["at"] < ttl else None
    except (OSError, ValueError, KeyError):
        return None


def _store(key: str, value):
    atomic_json(CACHE / f"{key}.json", {"at": time.time(), "v": value})


def _tokens(name: str) -> set[str]:
    return {{"technical": "teknik", "technology": "teknoloji"}.get(t, t) for t in fold(name).split() if t not in ("universitesi", "university", "of", "the", "ve")}


async def _institution(client, uni: dict) -> dict | None:
    key = "inst-" + hashlib.sha1(uni["id"].encode()).hexdigest()[:12]
    hit = _cached(key, 90 * 86400)
    if hit is not None:
        return hit or None
    want, best = _tokens(uni["name"]), None
    for q in dict.fromkeys(x for x in (uni.get("name_en"), uni["name"]) if x):
        r = await client.get(reading.OPENALEX + "/institutions", params=OPENALEX_PARAMS | {"search": q, "filter": "country_code:TR", "per_page": 10})
        if r.status_code != 200:
            continue
        for inst in r.json().get("results", []):
            names = [inst.get("display_name", ""), *(inst.get("display_name_alternatives") or [])]
            en = _tokens(uni.get("name_en") or "")
            if any(_tokens(n) == want or (en and _tokens(n) == en) for n in names):
                if not best or (inst.get("works_count") or 0) > (best.get("works_count") or 0):
                    best = inst
        if best:
            break
    value = {"id": best["id"].rsplit("/", 1)[-1], "name": best["display_name"]} if best else {}
    _store(key, value)
    return value or None


def _plain(text: str) -> str:
    """Characters with a meaning in OpenAlex filters (comma, pipe, colon, wildcards) are removed."""
    return " ".join(re.sub(r"[,|:;!?*~()\[\]{}\"\\/]+", " ", text).split())


def _any_word(text: str) -> str:
    words = list(dict.fromkeys(w for w in re.findall(r"[^\W\d_]{4,}", text)))[:9]
    return " OR ".join(words) if len(words) >= 3 else ""


async def _query(client, text: str, scope: str, field: str, per_page: int = 200) -> list[dict]:
    async with _OPENALEX_GATE:
        r = await client.get(reading.OPENALEX + "/works", params=OPENALEX_PARAMS | {
            "filter": f"{scope},{field}:{text}", "per_page": per_page, "sort": "relevance_score:desc",
            "select": "id,title,publication_year,cited_by_count,doi,authorships,primary_topic,relevance_score"})
    r.raise_for_status()
    return r.json().get("results", [])


def _country() -> str:
    return f"{reading.TR},from_publication_date:{date.today().year - YEARS}-01-01"


def _field(work: dict) -> str:
    return ((work.get("primary_topic") or {}).get("field") or {}).get("display_name") or ""


async def _works(client, query: str, scopes: list[str]) -> tuple[list[dict], Counter]:
    """Works about the topic, each with `rel` (0-1), and the academic fields the topic belongs to. `scopes`: OpenAlex
    filters to look in (an institution, groups of ORCIDs); empty means the whole country.

    Title and abstract are searched first: a full-text hit may be a single passing mention. Wider searches run only
    when that finds too little, and count for less. Relevance is measured against the best works in the whole
    country, so a weak match does not look strong just because it is the best one inside a single university."""
    text = _plain(query)
    steps = [(text, "title_and_abstract.search", 1.0, .3), (text, "default.search", .6, .5), (_any_word(text), "title_and_abstract.search", .6, .5)]
    if " OR " in text:
        steps = [(text, "title_and_abstract.search", 1.0, .4)]
    found, fields = {}, Counter()
    for n, (words, field, weight, floor) in enumerate(steps):
        if not words:
            continue
        wide = await _query(client, words, _country(), field, 50 if scopes else 200)
        # The first scopes hold the staff whose declared field fits best; the wider searches stay with them.
        groups = await asyncio.gather(*(_query(client, words, scope, field) for scope in (scopes if n == 0 else scopes[:4])))
        rows = [w for group in groups for w in group] if scopes else wide
        top = [w.get("relevance_score") or 0 for w in wide[:5]]
        ref = sum(top) / len(top) if top else 0
        for w in wide[:50]:
            rel = min(1.0, (w.get("relevance_score") or 0) / ref) if ref else 0
            if rel >= floor and _field(w):
                fields[_field(w)] += weight * rel * rel
        for w in rows:
            rel = min(1.0, (w.get("relevance_score") or 0) / ref) if ref else 0
            if rel >= floor and w["id"] not in found:
                found[w["id"]] = {**w, "rel": rel * weight}
        if len(found) >= (12 if scopes else 40):
            break
    return list(found.values()), fields


# ------------------------------------------------------------------ university staff from saved YÖK lists (no request)
def _same_university(a: str, b: str) -> bool:
    x, y = _tokens(a), _tokens(b)
    return bool(x) and x == y


async def _known() -> list[dict]:
    from .wa_bot import _known_people
    return await asyncio.to_thread(_known_people)


async def _staff(uni: dict) -> tuple[list[dict], bool]:
    """(people, complete): the saved full staff list of the university, or the parts of it saved so far."""
    full = await asyncio.to_thread(yokdir._stale, "unistaff-" + uni["id"])
    if full:
        return [yokdir.public_person(p, uni.get("raw") or "") for p in full], True
    return [p for p in await _known() if _same_university(p.get("university") or "", uni["name"])], False


def _phrases(person: dict) -> list[tuple[str, float]]:
    """What the person declares on YÖK, with the weight of each kind; the department only when nothing else is given."""
    words = {fold(k): k for k in person.get("keywords") or [] if k}
    out = [(k, 1.0) for k in words.values()] + ([(person["field"], .75)] if person.get("field") and fold(person["field"]) not in words else [])
    return out or ([(person["department"], .5)] if person.get("department") else [])


async def _expertise(q: str, english: str, staff: list[dict]) -> dict[str, float]:
    """How well each declared field or keyword of the staff fits the topic: 1 direct, 0.35 close. The model judges the
    whole list ("magnet" and "Elektrik Makineleri" share no word); without a model, shared words decide."""
    count = Counter(fold(text) for p in staff for text, _ in _phrases(p))
    label = {fold(text): text for p in staff for text, _ in _phrases(p)}
    names = [k for k, _ in count.most_common(2400) if k]
    out: dict[str, float] = {}
    llm = None
    try:
        llm = await asyncio.wait_for(LLM().probe(), 10)
    except Exception:  # noqa: BLE001  the word match below still works
        pass

    async def ask(part: list[str]):
        schema = {"type": "object", "properties": {k: {"type": "array", "items": {"type": "integer"}} for k in ("strong", "related")}, "required": ["strong", "related"]}
        data = await llm.json(
            f"A student looks for a thesis or project adviser on this topic: {q}" + (f" ({english})" if english else "") +
            "\nBelow are numbered research fields that academics declare. strong: numbers of fields whose researchers work directly on this topic. "
            "related: numbers of close fields that could partly supervise it. Leave out everything else; broad words alone are not enough.\n"
            + "\n".join(f"{i}. {label[k]}" for i, k in enumerate(part)), schema, timeout=30, fast=True) or {}
        for kind, value in (("related", .35), ("strong", 1.0)):
            for i in data.get(kind) or []:
                if isinstance(i, int) and 0 <= i < len(part):
                    out[part[i]] = value

    if llm is not None and llm.available and names:
        await asyncio.gather(*(ask(names[i:i + 800]) for i in range(0, len(names), 800)), return_exceptions=True)
    if not out:
        want = {t[:6] for t in fold(f"{q} {english}").split() if len(t) >= 4}
        for k in names:
            hits = len(want & {t[:6] for t in k.split() if len(t) >= 4})
            if hits:
                out[k] = 1.0 if hits >= 2 or len(want) == 1 else .35
    return out


def _fit_of(person: dict, levels: dict[str, float]) -> tuple[float, list[str]]:
    marks = sorted(((levels.get(fold(t), 0) * w, t) for t, w in _phrases(person)), reverse=True)
    marks = [m for m in marks if m[0] > 0]
    return (min(1.0, marks[0][0] * .85 + .07 * (len(marks) - 1)), [t for _, t in marks[:4]]) if marks else (0.0, [])


def _yok_key(name: str, institution: str) -> str:
    return "yok-" + hashlib.sha1(f"{fold(name)}|{fold(institution)}".encode()).hexdigest()[:16]


def cached_yok(name: str, institution: str) -> dict | None:
    """Yalnız önbellek: aramalar YÖK'e hiç istek atmaz. Boş sözlük = YÖK'te eşleşmedi (o da önbellekte)."""
    return _cached(_yok_key(name, institution), 30 * 86400)


_ONE = asyncio.Semaphore(1)  # zenginleştirme YÖK'e tek tek gider, asla paralel değil


def _initials(name: str) -> bool:
    """"M. Yilmaz", "A B Kaya": tek harfli ad parçası varsa YÖK "içerir" araması anlamsız ve pahalı."""
    return any(len(t.strip(".-")) <= 1 for t in name.replace(".", ". ").split() if t.strip(".-"))


async def lookup(name: str, institution: str, theses: bool = False, cache_only: bool = False) -> dict:
    """Tek kişinin YÖK unvan/birim bilgisi (1 istek); `theses` ile yönetilen tezler (+1 istek).
    Yalnız kullanıcı karttaki düğmeye basınca canlı çağrılır; `cache_only` YÖK'e hiç gitmez."""
    key = _yok_key(name, institution)
    hit = cached_yok(name, institution)
    if hit is not None and (not theses or not hit.get("yok_id") or "theses" in hit):
        return hit
    if cache_only:
        return {"cached": False, **(hit or {})}
    if hit is None and _initials(name):
        _store(key, {})
        return {}
    if yokdir.paused():
        return {"paused": True}
    out = dict(hit or {})
    try:
        async with _ONE:
            if hit is None:
                people = await yokdir.search_people(name, 20)
                want = _tokens(institution)
                same = [p for p in people if fold(p["name"]) == fold(name)]
                match = next((p for p in same if not want or want <= _tokens(p.get("university", "")) or _tokens(p.get("university", "")) <= want), None)
                if not match and len(same) == 1:  # kurum adı İngilizce geldiyse: aynı adlı tek kişi
                    match = same[0]
                if match:
                    out = {k: match.get(k) or "" for k in ("title", "university", "faculty", "department", "yok_id", "url", "field")}
                    out["keywords"] = match.get("keywords") or []
                _store(key, out)  # eşleşmeyen de saklanır: aynı isim için tekrar sorulmaz
            if theses and out.get("yok_id") and "theses" not in out:
                async with yokdir._client(10) as client:
                    rows = await yokdir.api(client, f"/tez/yurt/ici/yonetilen/{out['yok_id']}") or []
                done = [r for r in rows if "devam" not in fold(r.get("durumAdi") or "")]
                out["theses"] = len(done)
                out["theses_phd"] = sum(1 for r in done if "doktora" in fold(r.get("tezTurAd") or ""))
                out["theses_recent"] = sum(1 for r in done if str(r.get("yil") or "0")[:4].isdigit() and int(str(r.get("yil"))[:4]) >= date.today().year - YEARS)
                out["thesis_titles"] = [clean_title(r.get("tezAdi") or "") for r in sorted(done, key=lambda r: str(r.get("yil") or ""), reverse=True)[:3]]
                _store(key, out)
    except (httpx.HTTPError, ValueError, TypeError, KeyError):
        return {**out, "paused": yokdir.paused(), "error": True}
    return out


def _orcid(value) -> str:
    return str(value or "").rstrip("/").rsplit("/", 1)[-1].upper()


async def find(q: str, uni_id: str = "", mode: str = "tez", english: str = "", from_staff: bool = True) -> dict:
    """Advisers for a topic. With a university, its own staff list leads: everybody on it is considered (declared
    fields and works of all years, wherever they were written) and nobody outside a complete list is shown.
    Without one, authors of recent works in the country. `from_staff=False`: only the author search."""
    q = " ".join(q.split())[:400]
    unis = await yokdir.university_list()
    uni = next((u for u in unis if u["id"] == uni_id), None) if uni_id else None
    staff, complete = await _staff(uni) if uni and from_staff else ([], False)
    # Bump the number when the ranking changes: older files must not be shown.
    key = "find5-" + hashlib.sha1(f"{fold(q)}|{uni_id}|{mode}|{fold(english)}|{len(staff)}|{from_staff}".encode()).hexdigest()[:16]
    hit = _cached(key, 6 * 3600)
    if hit is not None:
        return hit
    fits: dict[int, tuple[float, list[str]]] = {}
    if staff:
        staff = [p for p in staff if any(t in (p.get("title") or "").lower() for t in ADVISOR_TITLES)]
        levels = await _expertise(q, english, staff)
        fits = {i: _fit_of(p, levels) for i, p in enumerate(staff)}
    by_orcid = {_orcid(p["orcid"]): i for i, p in enumerate(staff) if p.get("orcid")}
    async with reading._client() as client:
        inst = await _institution(client, uni) if uni else None
        if uni and not inst and not staff:
            return {"items": [], "query": q, "english": english, "university": uni["name"], "message": "Bu üniversite OpenAlex'te eşleştirilemedi; filtresiz dene."}
        ids = sorted(by_orcid, key=lambda o: -fits[by_orcid[o]][0])
        scopes = ["authorships.author.orcid:" + "|".join(ids[i:i + 90]) for i in range(0, len(ids), 90)]
        if inst:
            since = "" if staff else f",from_publication_date:{date.today().year - YEARS}-01-01"
            scopes.insert(min(1, len(scopes)), f"authorships.institutions.id:{inst['id']}{since}")
        results = await asyncio.gather(*(_works(client, text, scopes) for text in dict.fromkeys(x for x in (english, q) if x)), return_exceptions=True)
    best_of, fields = {}, Counter()
    for result in results:
        if isinstance(result, Exception):
            continue
        fields.update(result[1])
        for w in result[0]:
            if w["id"] not in best_of or w["rel"] > best_of[w["id"]]["rel"]:
                best_of[w["id"]] = w
    works = sorted(best_of.values(), key=lambda w: -w["rel"])
    if not works and not any(f for f, _ in fits.values()) and all(isinstance(r, Exception) for r in results):
        raise httpx.HTTPError("OpenAlex")
    main_field = max(fields.values(), default=0)

    # Saved staff by surname: gives titles without a request, and tells who is not at that university.
    by_surname: dict[str, list[tuple[int, dict]]] = {}
    for i, p in enumerate(staff if uni else await _known()):
        by_surname.setdefault((fold(p["name"]).split() or [""])[-1], []).append((i, p))

    def on_list(name: str, institution: str = "") -> tuple[int, dict] | None:
        rows = [(name_score(name, p["name"]), i, p) for t in fold(name).split() for i, p in by_surname.get(t, [])
                if not institution or _same_university(p.get("university") or "", institution)]
        rows += [(name_score(p["name"], name), i, p) for _, i, p in rows]
        rows = sorted((r for r in rows if r[0] >= .9), key=lambda r: -r[0])
        return (rows[0][1], rows[0][2]) if rows and len({r[1] for r in rows if r[0] == rows[0][0]}) == 1 else None

    turkish = {frozenset(_tokens(n)): u for u in unis for n in (u.get("name_en"), u["name"]) if n}
    full_lists: dict[str, bool] = {}
    now, people = date.today().year, {}

    def entry(pid, name, orcid="", person=None):
        return people.setdefault(pid, {"name": name, "orcid": orcid, "openalex": "", "person": person, "institutions": {}, "works": [],
                                       "sum": 0.0, "fit": 0.0, "citations": 0, "last": 0, "topics": {}})

    for w in works:
        year = w.get("publication_year") or 0
        # A work from a field the topic hardly belongs to (magnet: paediatrics) counts for less.
        share = fields.get(_field(w), 0) / main_field if main_field else 1
        crowd = min(1.0, 8 / max(1, len(w.get("authorships") or [])))  # hundreds of authors: weak evidence for each
        fit = w["rel"] * (.25 + .75 * min(1.0, share * 2)) * crowd
        age = 1.0 if year >= now - YEARS else .6
        for a in w.get("authorships") or []:
            author = a.get("author") or {}
            name, orcid = author.get("display_name") or "", _orcid(author.get("orcid"))
            insts = [i for i in a.get("institutions") or [] if i.get("country_code") == "TR" and i.get("type") == "education"
                     and (not inst or (i.get("id") or "").endswith(inst["id"]))]
            if not author.get("id") or not name:
                continue
            index = by_orcid.get(orcid) if orcid else None
            if index is None and staff and insts:
                index = (on_list(name) or (None,))[0]
            if index is not None:
                p = entry(("staff", index), staff[index]["name"], orcid, staff[index])
            elif insts and not complete:
                p = entry(("name", fold(name), insts[0].get("display_name", "")), name, orcid)
            else:
                continue
            if any(x["id"] == w["id"] for x in p["works"]):
                continue
            p["openalex"] = p["openalex"] or author["id"].rsplit("/", 1)[-1]
            if insts:
                label = insts[0].get("display_name", "")
                p["institutions"][label] = max(p["institutions"].get(label, 0), year)
            p["works"].append({"id": w["id"], "title": clean_title(w.get("title") or ""), "year": year, "citations": w.get("cited_by_count") or 0,
                               "doi": (w.get("doi") or "").replace("https://doi.org/", ""), "fit": fit})
            # Squared: many weak matches cannot beat a real expert. Citations only scale it.
            p["sum"] += fit * fit * age * (1.0 + .08 * math.log1p(w.get("cited_by_count") or 0))
            p["fit"] = max(p["fit"], fit)
            p["citations"] += w.get("cited_by_count") or 0; p["last"] = max(p["last"], year)
            topic = (w.get("primary_topic") or {}).get("display_name")
            if topic: p["topics"][topic] = p["topics"].get(topic, 0) + 1
    for i, (fit, _) in fits.items():
        if fit >= .25:
            entry(("staff", i), staff[i]["name"], _orcid(staff[i].get("orcid")) if staff[i].get("orcid") else "", staff[i])

    chats = {fold(c.get("name") or ""): c for c in history.list_all()}
    items = []
    for (kind, *rest), p in people.items():
        expert, matched = fits.get(rest[0], (0.0, [])) if kind == "staff" else (0.0, [])
        published = 1 - math.exp(-p["sum"] / 1.2)
        # A declared field alone stays below somebody who has really published on the topic.
        score = 1 - (1 - .85 * published) * (1 - .5 * expert)
        if score < .1 or (not p["works"] and expert < .5):
            continue
        lookup = max(p["institutions"], key=p["institutions"].get) if p["institutions"] else (uni or {}).get("name", "")
        home = uni or turkish.get(frozenset(_tokens(lookup)))
        institution = home["name"] if home else lookup
        person = p["person"]
        if not person and not uni:
            person = (on_list(p["name"], institution) or (0, None))[1]
            if not person and home:
                if home["id"] not in full_lists:
                    full_lists[home["id"]] = await asyncio.to_thread(lambda path=yokdir._cache("unistaff-" + home["id"]): path.exists())
                if full_lists[home["id"]]:
                    continue  # the full list of that university is saved and this person is not on it: moved or never staff
        cached = cached_yok(p["name"], lookup)
        yok = {**(cached or {})}
        if person:
            yok.update({k: v for k, v in person.items() if v and k in ("title", "university", "faculty", "department", "yok_id", "url", "field", "keywords")})
        chat = chats.get(fold(p["name"]))
        title = yok.get("title") or (chat or {}).get("title") or ""
        eligible = any(t in title.lower() for t in ADVISOR_TITLES) if title else None
        if eligible is False:
            continue
        score = min(.99, score * (1 + min(.15, (yok.get("theses_recent") or 0) * .03)))
        works_ = sorted(p["works"], key=lambda w: (-round(w["fit"], 1), -w["year"], -w["citations"]))  # the works that explain the match come first
        items.append({"openalex": p["openalex"], "name": p["name"], "orcid": p["orcid"], "institution": yok.get("university") or institution,
                      "lookup_institution": lookup or institution, "yok_checked": bool(person) or cached is not None,
                      "title": title, "faculty": yok.get("faculty", ""), "department": yok.get("department", ""), "field": yok.get("field", ""),
                      "keywords": yok.get("keywords", []), "expertise": matched, "yok_id": yok.get("yok_id", ""), "yok_url": yok.get("url", ""),
                      "chat_id": (chat or {}).get("id", ""), "job_id": (chat or {}).get("job_id", ""),
                      "works": len(p["works"]), "citations": p["citations"], "last_year": p["last"], "active": p["last"] >= now - 2,
                      "theses": yok.get("theses"), "theses_phd": yok.get("theses_phd"), "theses_recent": yok.get("theses_recent"), "thesis_titles": yok.get("thesis_titles", []),
                      "topics": [t for t, _ in sorted(p["topics"].items(), key=lambda kv: -kv[1])[:3]] or matched[:3],
                      "samples": [{k: v for k, v in w.items() if k != "id"} for w in works_[:3]],
                      "eligible": eligible, "score": round(score, 3), "match": max(1, round(100 * score))})
    items.sort(key=lambda x: (-x["score"], -x["works"], x["name"]))
    note = "" if not uni or not from_staff or complete else "Bu üniversitenin tam kadro listesi kayıtlı değil; yayınlardan ve kayıtlı bölümlerden bulunanlar gösteriliyor, eksik olabilir."
    out = {"items": items[:30], "query": q, "english": english, "university": uni["name"] if uni else "", "mode": mode, "works": len(works),
           "staff": len(staff) if complete else 0, "years": 0 if staff else YEARS, "note": note, "message": ""}
    if items:
        _store(key, out)
    return out
