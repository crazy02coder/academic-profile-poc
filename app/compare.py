"""Side-by-side figures for the "Karşılaştır" page: universities, academics and firms.

Each part answers {"values": {row key: number, text or list}, "notes": {row key: short remark}}. A figure that is not
known is left out or None, never 0: the page shows "—" and does not rank it. Everything goes through the same saved
records as the detail pages (local, then git, then the source).
"""
from __future__ import annotations

import asyncio
import re
import statistics
import time

from . import academic_score, atlas, firm_facts, firms, history, patents, performance, quartiles, uni_facts, yokdir
from .text import fold

PATENT_LIMIT = 200  # records that patents.py downloads per search


def _out(values: dict, notes: dict | None = None) -> dict:
    return {"values": {k: v for k, v in values.items() if v is not None}, "notes": notes or {}}


def _ratio(a, b, digits: int = 1):
    return round(a / b, digits) if a is not None and b else None


def _year(value) -> int:
    m = re.search(r"(?:19|20)\d{2}", str(value or ""))
    return int(m[0]) if m else 0


# ------------------------------------------------------------------ universities
def uni_key(table: dict, name: str) -> str:
    """Key of a university in a table keyed by folded name; "bilkent universitesi" also finds "ihsan dogramaci bilkent universitesi"."""
    want = fold(name)
    if want in table:
        return want
    near = [k for k in table if (k.endswith(" " + want) or want.endswith(" " + k)) and min(len(k.split()), len(want.split())) >= 2]
    return near[0] if len(near) == 1 else ""


async def uni_general(uid: str) -> dict:
    d = await uni_facts.facts(uid, scan_staff=False) or {}
    r, scale, units, ident = d.get("research") or {}, d.get("scale") or {}, d.get("units") or {}, d.get("identity") or {}
    notes: dict = {}
    staff = (d.get("academics") or {}).get("total")
    if not staff and (staff := (scale.get("staff") or {}).get("value")):
        notes["staff"] = "Vikipedi'den"
    if not staff:
        notes["staff"] = "Üniversitenin sayfası açılınca YÖK'ten gelir"
    students = (scale.get("students") or {}).get("value")
    if students and (d.get("sources") or {}).get("students") != "YÖK İstatistik":
        notes["students"] = "Vikipedi'den"
    now = time.localtime().tm_year
    trend = [t for t in r.get("trend") or [] if t.get("year") and t["year"] < now]  # the running year is incomplete
    recent = sum(t["works"] for t in trend if t["year"] >= now - 5) if trend else None
    graduate = [(scale.get(k) or {}).get("value") for k in ("graduate", "doctoral")]
    return _out({
        "founded": ident.get("founded"), "type": (ident.get("type") or "").replace(" üniversitesi", "") or None, "city": ident.get("city"),
        "works": r.get("works"), "works5": recent, "trend": [[t["year"], t["works"]] for t in trend] or None,
        "citations": r.get("citations"), "cites_per_work": _ratio(r.get("citations"), r.get("works")),
        "h_index": r.get("h_index"), "i10": r.get("i10_index"), "works_per_staff": _ratio(recent, staff, 2),
        "students": students, "graduate_students": sum(x or 0 for x in graduate) if any(graduate) else None,
        "staff": staff, "students_per_staff": _ratio(students, staff),
        "faculties": units.get("faculties") or None, "departments": units.get("departments") or None,
    }, notes)


async def uni_projects(uid: str, name: str) -> dict:
    d = await firms.university_cordis(uid, name)
    if d.get("error"):
        return _out({}, {"eu_projects": "CORDIS yanıt vermedi"})
    rows = d["projects"]
    grants = [x["grant"] for x in rows if x.get("grant")]
    return _out({"eu_projects": len(rows), "eu_coordinator": sum(x["role"] == "Koordinatör" for x in rows),
                 "eu_grant": sum(grants) if grants or not rows else None,
                 "eu_active": sum(x["end"] >= time.strftime("%Y-%m-%d") for x in rows)})


async def uni_atlas(uid: str, name: str, outlook: dict) -> dict:
    try:
        d = await asyncio.wait_for(atlas.programs(name), 40)
    except Exception:  # noqa: BLE001 - without Atlas the rows stay empty
        d = None
    programs = (d or {}).get("programs") or []
    if not programs:
        return _out({}, {"programs": "YÖK Atlas'ta kayıt yok ya da yanıt vermedi"})
    degree = [p for p in programs if p.get("level") == "Lisans"]
    values: dict = {"programs": len({p.get("group") or p["name"] for p in degree}) or None,
                    "associate_programs": len({p.get("group") or p["name"] for p in programs if p.get("level") != "Lisans"}) or None,
                    "quota": sum(p.get("quota") or 0 for p in programs) or None}
    # Fill rate: the newest year in which the placement figure is published.
    latest = max((y["year"] for p in programs for y in p.get("years") or [] if y.get("placed") is not None and y.get("quota")), default=0)
    filled = [y for p in programs for y in p.get("years") or [] if y["year"] == latest and y.get("placed") is not None and y.get("quota")]
    if filled:
        values["fill"] = round(100 * sum(min(y["placed"], y["quota"]) for y in filled) / sum(y["quota"] for y in filled), 1)
    for kind, key in (("SAY", "say"), ("EA", "ea"), ("SÖZ", "soz")):
        ranks = [next((y["rank"] for y in sorted(p.get("years") or [], key=lambda y: -y["year"]) if y.get("rank")), None)
                 for p in degree if p.get("score_type") == kind]
        if ranks := [r for r in ranks if r]:
            values[f"rank_{key}"], values[f"median_{key}"] = min(ranks), round(statistics.median(ranks))
    english = sum(fold(p.get("language") or "") == "ingilizce" for p in degree)
    values["english"] = round(100 * english / len(degree)) if degree else None
    notes = {"fill": f"{latest} yerleştirmesi"} if filled else {}
    # Nationwide employment rate (TÜİK) of the departments this university has; not the university's own graduates.
    table = {fold(x["bolum"]): x for x in outlook.get("departments") or []}
    rates = [r for g in {fold(p.get("group") or "") for p in degree} if g in table
             if (r := (table[g].get("istihdam") or {}).get(max(table[g].get("istihdam") or {"": 0}))) is not None]
    if len(rates) >= 3:
        values["field_employment"] = round(statistics.mean(rates), 1)
        notes["field_employment"] = f"{len(rates)} bölüm"
    return _out(values, notes)


def uni_career(name: str, outlook: dict) -> dict:
    values, notes = {}, {}
    table = outlook.get("universiteler") or {}
    times = {int(y): v for y, v in ((table.get(uni_key(table, name)) or {}).get("sure") or {}).items() if v is not None}
    if times:
        year = max(times)
        values["first_job"] = times[year]
        notes["first_job"] = f"{year - 1}-{year} mezunları"
    table = (outlook.get("iskur") or {}).get("uni") or {}
    groups = [v for v in ((table.get(uni_key(table, name)) or {}).get("g") or {}).values() if v and len(v) == 4]
    if groups:
        values["job_6m"] = round(statistics.mean(v[0] + v[1] for v in groups), 1)
        values["job_12m"] = round(statistics.mean(v[0] + v[1] + v[2] for v in groups), 1)
        notes["job_6m"] = notes["job_12m"] = f"{len(groups)} bölüm grubu"
    return _out(values, notes)


async def uni_teknofest(name: str) -> dict:
    from . import teknofest
    try:
        return _out({"teknofest": len((await teknofest.search(uni=name))["items"])})
    except Exception:  # noqa: BLE001 - side information
        return _out({})


# ------------------------------------------------------------------ academics
def _h(cites: list[int]) -> int:
    return sum(c >= i for i, c in enumerate(sorted(cites, reverse=True), 1))


def person_record(job_id: str) -> dict | None:
    result = history.load_result(job_id)
    if not result:
        return None
    prof, pubs = result.get("profile") or {}, [p for p in result.get("publications") or [] if p.get("title")]
    quartiles.annotate(pubs)
    now, sections = time.localtime().tm_year, (prof.get("yok") or {}).get("sections") or {}
    known = any(sections.values())  # a quick profile has no YÖK record: its projects and theses are unknown, not zero
    kinds = [academic_score.classify(p) or "" for p in pubs]
    qs = [str((p.get("quartile") or {}).get("q") or "").upper() for p in pubs]
    cites = [int(p.get("citations") or 0) for p in pubs]
    years = [y for p in pubs if 1950 < (y := _year(p.get("year"))) <= now + 1]
    meta = ((result.get("recon") or {}).get("sources_meta") or {})
    notes: dict = {}
    values: dict = {
        "title": prof.get("title"), "institution": prof.get("institution"), "department": prof.get("department"),
        "pubs": len(pubs), "pubs5": sum(now - 5 <= y < now for y in years),
        "conf": sum(k.startswith("conf") for k in kinds), "books": sum(k.startswith(("book", "chapter")) for k in kinds),
        "first_year": min(years) if years else None,
        "trend": [[y, years.count(y)] for y in range(now - 10, now)] if years else None,
        "cites": sum(cites), "cites_per_pub": _ratio(sum(cites), len(pubs)), "h_own": _h(cites),
        "h_openalex": (meta.get("openalex") or {}).get("h_index"), "h_scholar": (meta.get("scholar") or {}).get("h_index"),
    }
    if any(qs):
        values |= {f"q{i}": qs.count(f"Q{i}") for i in range(1, 5)}
    elif pubs:
        notes["q1"] = "Dergi çeyreği bulunamadı"
    if known:
        values |= {"projects": len(sections.get("projects") or []), "theses": len(sections.get("theses") or []),
                   "courses": len({fold(c.get("title") or "") for c in sections.get("courses") or []}),
                   "awards": len(sections.get("awards") or []), "admin": len(sections.get("admin") or [])}
    else:
        for key in ("projects", "theses", "courses", "awards", "admin"):
            notes[key] = "Profilde YÖK bilgisi yok"
    if result.get("patents_v"):
        values["patents"], notes["patents"] = len(result.get("patents") or []), "EPO"
    elif known:
        values["patents"], notes["patents"] = len(sections.get("patents") or []), "YÖK kaydı"
    else:
        notes["patents"] = "Profilde patent taranmamış"
    return _out(values, notes)


async def person_score(job_id: str) -> dict:
    result = await asyncio.to_thread(history.load_result, job_id)
    if not result:
        return _out({})
    await asyncio.to_thread(quartiles.annotate, result.get("publications") or [])
    works, complete = await performance.enrich(job_id, result, time.localtime().tm_year - 4)
    d = await asyncio.to_thread(performance.score, result, works, 5, complete)
    known = any((((result.get("profile") or {}).get("yok") or {}).get("sections") or {}).values())
    values = {f"score_{i['key']}": i["points"] for i in d["items"] if i["known"] and (known or i["key"] in ("yayin", "atif"))}
    if known:  # without the YÖK record the total would count missing projects and theses as zero
        values["score"] = d["total"]
    return _out(values, {} if known else {k: "Profilde YÖK bilgisi yok" for k in ("score", "score_proje", "score_egitim")})


# ------------------------------------------------------------------ firms
async def firm_academics(fid: str) -> dict:
    d = await firms.firm_detail(fid) or {}
    people = d.get("academics") or []
    if not people and d.get("errors"):
        return _out({}, {"academics": "Kaynaklar yanıt vermedi"})
    places = {fold(p.get("institution") or "") for p in people} - {""}
    return _out({"academics": len(people), "papers": d.get("papers"), "institutions": len(places), "ardeb": len(d.get("ardeb") or [])},
                {"academics": "Bazı kaynaklar eksik"} if d.get("errors") else {})


async def firm_projects(fid: str) -> dict:
    d = await firms.firm_cordis(fid) or {}
    if d.get("error"):
        return _out({}, {"eu_projects": "CORDIS yanıt vermedi"})
    rows = d.get("projects") or []
    grants = [x["firm_grant"] for x in rows if x.get("firm_grant")]
    return _out({"eu_projects": len(rows), "eu_coordinator": sum(x["role"] == "Koordinatör" for x in rows),
                 "eu_grant": sum(grants) if grants or not rows else None})


async def firm_teydeb(fid: str) -> dict:
    d = await firms.firm_teydeb(fid) or {}
    return _out({}, {"teydeb": "TÜBİTAK kaydı alınamadı"}) if d.get("error") else _out({"teydeb": len(d.get("projects") or [])})


async def firm_identity(fid: str) -> dict:
    d = await firm_facts.facts(fid, False) or {}
    ident, group = d.get("identity") or {}, firms._groups().get(fid) or {}
    people = ident.get("employees") or {}
    value = people.get("value") if isinstance(people, dict) else None
    exact = value if isinstance(value, (int, float)) else None
    # LinkedIn gives a size band such as "1,001-5,000"; it is shown as text and not ranked.
    return _out({"founded": ident.get("founded"), "city": ident.get("hq") or ", ".join(sorted(x for x in group.get("cities") or [] if x)) or None,
                 "sector": ", ".join(sorted(x for x in group.get("sectors") or [] if x)[:3]) or ident.get("industry"),
                 "employees": exact if exact is not None else str(value) if value else None},
                {"employees": str(people["year"])} if isinstance(people, dict) and people.get("year") else {})


async def firm_patents(fid: str) -> dict:
    return _patents(await firms.firm_patents(fid) or {})


def _patents(d: dict) -> dict:
    if not d.get("enabled"):
        return _out({}, {"patents": "EPO anahtarı tanımlı değil"})
    if d.get("error"):
        return _out({}, {"patents": "EPO yanıt vermedi"})
    items, total, now = d.get("items") or [], d.get("total") or 0, time.localtime().tm_year
    if total <= PATENT_LIMIT:
        return _out({"patents": len(items), "patents5": sum(now - 5 <= _year(x.get("year")) < now for x in items)})
    if not items:
        return _out({}, {"patents": "EPO'da ada göre ayrılamadı"})
    # Only the first records are downloaded and some hits belong to other applicants: scale the total by the share that matched.
    share = min(1, len(items) / PATENT_LIMIT)
    return _out({"patents": max(len(items), round(total * share))}, {"patents": "Yaklaşık", "patents5": "Kayıt çok, yıllara ayrılamadı"})


async def uni_name(uid: str) -> str:
    return ((await yokdir._university(uid)) or {}).get("name") or ""
