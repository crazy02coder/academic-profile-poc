"""Performance score of one academic (out of 100): publication quality, citation impact, projects/patents, teaching.

The weights live in app/criteria/akademik_puan.json ("performans") and are a proposal, not a university regulation.
OpenAlex fills what the saved profile lacks: author order, corresponding author, field-normalised citations (FWCI) and
the journal's ISSN. Without OpenAlex the score is computed from the saved profile and the missing part is left out.
"""
from __future__ import annotations

import json
import logging
import re
import time
from datetime import date

import httpx

from . import quartiles
from .academic_score import CATS, _low, _year, classify, criteria
from .config import OPENALEX_PARAMS, ROOT
from .text import doi_key, name_score

logger = logging.getLogger(__name__)
CACHE = ROOT / "data" / "performance"
TTL = 7 * 86400
ROLES = {"tek": "tek yazar", "ilk": "1. yazar", "sorumlu": "sorumlu yazar", "ikinci": "2. yazar", "son": "son yazar"}


def _key(p: dict) -> str:
    if doi := doi_key(p.get("doi")):
        return "doi:" + doi
    m = re.fullmatch(r"https://openalex\.org/(W\d+)", str(p.get("source_id") or ""))
    return "id:" + m[1] if m else ""


def _facts(w: dict, name: str) -> dict:
    authors = w.get("authorships") or []
    best, place = 0.0, 0
    for i, a in enumerate(authors, 1):
        s = max(name_score(name, (a.get("author") or {}).get("display_name") or ""), name_score(name, a.get("raw_author_name") or ""))
        if s > best:
            best, place = s, i
    if best < 0.7:
        place = 0
    return {"n": len(authors), "place": place, "corresponding": bool(place and authors[place - 1].get("is_corresponding")),
            "fwci": w.get("fwci"), "issn": ((w.get("primary_location") or {}).get("source") or {}).get("issn") or []}


async def enrich(job_id: str, result: dict, since: int) -> tuple[dict, bool]:
    """({publication key: facts}, complete). Saved for a week per profile; only missing works are asked again."""
    path = CACHE / f"{re.sub(r'[^A-Za-z0-9_-]', '', job_id)}.json"
    name = (result.get("profile") or {}).get("name") or ""
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
        if saved.get("name") != name or time.time() - saved["at"] > TTL:
            raise ValueError
    except (OSError, ValueError, KeyError, TypeError):
        saved = {"name": name, "at": time.time(), "works": {}}
    works = saved["works"]
    keys = {_key(p) for p in result.get("publications") or [] if classify(p) and _year(p.get("year")) >= since}
    need = sorted(k for k in keys if k and k not in works and not re.search(r"[|,]", k))
    if not need:
        return works, True
    ok = True
    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
        for kind in ("doi:", "id:"):
            part = [k.removeprefix(kind) for k in need if k.startswith(kind)]
            for i in range(0, len(part), 50):
                batch = part[i:i + 50]
                try:
                    r = await client.get("https://api.openalex.org/works", params={
                        "filter": ("doi:" if kind == "doi:" else "openalex:") + "|".join(batch), "per-page": 100,
                        "select": "id,doi,authorships,fwci,primary_location", **OPENALEX_PARAMS})
                    r.raise_for_status()
                    rows = r.json().get("results") or []
                except (httpx.HTTPError, ValueError) as exc:
                    logger.warning("performance: OpenAlex %s", type(exc).__name__)
                    ok = False
                    continue
                for w in rows:
                    k = "doi:" + doi_key(w.get("doi")) if kind == "doi:" else "id:" + str(w.get("id") or "").rsplit("/", 1)[-1]
                    works.setdefault(k, _facts(w, name))
                for k in batch:
                    works.setdefault(kind + k, {})          # asked, not in OpenAlex
    if ok:
        try:
            CACHE.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps(saved, ensure_ascii=False), encoding="utf-8")
            tmp.replace(path)
        except OSError:
            logger.warning("performance: cache not written")
    return works, ok


def _share(p: dict, f: dict, name: str, table: dict, equal_last: bool) -> tuple[float, int, int, str]:
    """(share, number of authors, place, reason). The best role counts; everyone else gets 1 / number of authors."""
    names = [str(a) for a in p.get("authors") or []]
    n, place = f.get("n") or len(names) or 1, f.get("place") or 0
    if not place and names:
        s, i = max((name_score(name, a), -i) for i, a in enumerate(names, 1))
        place = -i if s >= 0.7 else 0
        n = max(n, len(names))
    roles = []
    if n == 1:
        roles.append(("tek", table["ilk"]))
    elif place == 1:
        roles.append(("ilk", table["ilk"]))
    elif place == 2:
        roles.append(("ikinci", table["ikinci"]))
    # Without OpenAlex a list of 12 or 25 names may be cut short: its end is not the real last author.
    if n > 2 and place == n and not equal_last and (f.get("n") or n not in (12, 25)):
        roles.append(("son", table["son"]))
    if n > 1 and f.get("corresponding"):
        roles.append(("sorumlu", table["sorumlu"]))
    role, share = max(roles, key=lambda r: r[1], default=("", 0))
    if share <= 1 / n:
        return 1 / n, n, place, ROLES.get(role) or (f"{place}. yazar" if place else "yazar sırası bilinmiyor")
    return share, n, place, ROLES[role]


def _last_year(row: dict) -> int:
    f = row.get("fields") or {}
    years = [int(y) for y in re.findall(r"\b(?:19|20)\d\d\b", " ".join(map(str, (f.get("bitisTarihi") or "", row.get("extra") or "", row.get("detail") or ""))))]
    return max(years, default=0)


def score(result: dict, works: dict, years: int, complete: bool) -> dict:
    c = criteria()["performans"]
    K, now = c["kalemler"], date.today().year
    since = now - years + 1
    prof = result.get("profile") or {}
    yok, name = prof.get("yok") or {}, prof.get("name") or ""
    social = bool(re.search(r"sosyal|filoloji|hukuk|ilahiyat|eğitim bilimleri", _low(yok.get("area"))))
    pubs = [p for p in result.get("publications") or [] if p.get("title") and classify(p) and since <= _year(p.get("year")) <= now + 1]

    # A journal without an ISSN in the profile gets it from OpenAlex; only then is a missing quartile final.
    bare = [p for p in pubs if not p.get("quartile") and not p.get("issn") and (works.get(_key(p)) or {}).get("issn")]
    if bare:
        for p in bare:
            p["issn"] = works[_key(p)]["issn"]
        quartiles.annotate(bare)

    rows, impact = [], []
    for p in pubs:
        f, cat = works.get(_key(p)) or {}, classify(p)
        # The journal's quartile counts here whatever index label the record carries.
        q = _low((p.get("quartile") or {}).get("q")) if isinstance(p.get("quartile"), dict) else ""
        if q in ("q1", "q2", "q3", "q4") and not cat.startswith(("conf", "book", "chapter")):
            cat = q
        share, n, place, role = _share(p, f, name, c["yazar_sirasi"], social)
        base = K["yayin"]["puan"].get(cat, 0)
        row = {"title": p["title"], "year": _year(p.get("year")), "cat": cat, "cat_label": CATS[cat].replace("SCI/SSCI/AHCI · Q", "Q"),
               "authors": n, "place": place, "role": role, "share": round(share, 2), "points": round(base * share, 2)}
        rows.append(row)
        if isinstance(f.get("fwci"), (int, float)):
            impact.append({**row, "points": round(f["fwci"], 2), "note": "alan ortalamasının " + f"{f['fwci']:.1f}".replace(".", ",") + " katı"})
    rows.sort(key=lambda r: (-r["points"], -r["year"]))
    impact.sort(key=lambda r: -r["points"])

    sections = yok.get("sections") or {}
    projects = []
    for r in sections.get("projects") or []:
        if (y := _last_year(r)) < since:
            continue
        lead = False
        for part in re.split(r",|·", str(r.get("detail") or "")):
            m = re.match(r"\s*(.+?)\s*\(([^)]*)\)", part)
            if m and name_score(name, m[1]) >= 0.7 and re.search(r"yürütücü|koordinatör", _low(m[2])) and "yrd" not in _low(m[2]):
                lead = True
        projects.append({"title": r.get("title") or "", "year": y, "cat_label": "Proje · yürütücü" if lead else "Proje · ekip üyesi",
                         "points": K["proje"]["puan"]["yurutucu" if lead else "ekip"]})
    projects += [{"title": r.get("title") or "", "year": y, "cat_label": "Patent", "points": K["proje"]["puan"]["patent"]}
                 for r in sections.get("patents") or [] if (y := _last_year(r)) >= since]
    teach = []
    for r in sections.get("theses") or []:
        text = _low(" ".join(map(str, [r.get("group") or "", *(r.get("labels") or [])])))
        if "devam" in text or (y := _last_year(r)) < since:
            continue
        kind = "doktora" if re.search(r"doktora|yeterlik|uzmanlık", text) else "yuksek_lisans"
        teach.append({"title": r.get("title") or "", "year": y, "cat_label": "Biten doktora tezi" if kind == "doktora" else "Biten yüksek lisans tezi",
                      "points": K["egitim"]["puan"][kind]})
    courses = {(r.get("title"), _last_year(r)) for r in sections.get("courses") or [] if _last_year(r) >= since}
    if courses:
        teach.append({"title": f"{len(courses)} ders", "year": 0, "cat_label": "Ders",
                      "points": round(len(courses) * K["egitim"]["puan"]["ders"], 2)})

    def item(key, raw, need, lines, note, known=True):
        w = K[key]["agirlik"]
        return {"key": key, "label": K[key]["ad"], "weight": w, "raw": round(raw, 2), "need": round(need, 2), "known": known,
                "points": round(w * min(1, raw / need), 1) if known and need else 0, "count": len(lines), "note": note, "rows": lines}

    mean = sum(min(r["points"], c["atif_yayin_tavani"]) for r in impact) / len(impact) if impact else 0
    raw_pub = sum(r["points"] for r in rows)
    # One lucky paper must not give the full citation score: each is capped, and few papers count for less.
    effect = mean * min(1, len(impact) / max(1, c["atif_en_az_yayin"]))
    items = [
        item("yayin", raw_pub, K["yayin"]["yillik_hedef"] * years, rows, f"{len(rows)} yayın"),
        item("atif", effect, K["atif"]["hedef_kat"], impact,
             f"{len(impact)} yayın, ortalama {mean:.1f} kat".replace(".", ",") if impact else "Bu yayınlar için alan karşılaştırması yok", bool(impact) or complete),
        item("proje", sum(r["points"] for r in projects), K["proje"]["yillik_hedef"] * years, projects, f"{len(projects)} kayıt"),
        item("egitim", sum(r["points"] for r in teach), K["egitim"]["yillik_hedef"] * years, teach, f"{len(teach) - bool(courses)} biten tez, {len(courses)} ders"),
    ]
    known = sum(i["weight"] for i in items if i["known"])
    total = round(sum(i["points"] for i in items) * 100 / known, 1) if known else 0
    counts = {q: sum(r["cat"] == q for r in rows) for q in ("q1", "q2", "q3", "q4")}
    notes = [f"{since}-{now} arası sayıldı. Dergi çeyrekleri SJR listesinden; WoS/JCR çeyreği farklı olabilir."]
    if not complete:
        notes.append("OpenAlex'e ulaşılamadı: yazar sırası kayıtlı listeden alındı, atıf etkisi eksik olabilir. Sayfayı sonra yeniden açın.")
    if social:
        notes.append("Sosyal alanlarda son yazarlık ayrıca puanlanmadı.")
    unknown = sum(not r["place"] and r["authors"] > 1 for r in rows)
    if unknown:
        notes.append(f"{unknown} yayında yazar sırası bulunamadı; pay yazar sayısına göre verildi.")
    if not sections:
        notes.append("YÖK Akademik bilgisi yok; proje, tez ve ders puanı hesaplanamadı.")
    return {"years": years, "since": since, "until": now, "total": total, "items": items, "quartiles": counts,
            "no_quartile": sum(r["cat"] not in counts and not r["cat"].startswith(("conf", "book", "chapter")) for r in rows), "notes": notes}
