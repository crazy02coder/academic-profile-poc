"""Dil tespiti ve varlık çözümleme (tekilleştirme).

Klasik ER hattı: bloklama → çift puanlama → (belirsiz çiftlerde) LLM hakemliği → union-find.
  * Kesin eşleşme : aynı DOI veya aynı normalize başlık
  * Bulanık       : _close_titles ve yıl farkı ≤ 1
  * Çapraz dil    : TR/EN farklı dilde, yıl ±1, ortak yazar veya aynı dergi → Gemini'ye
                    "bu iki başlık aynı makalenin çevirisi mi?" sorulur; LLM yoksa
                    sınırlı TR→EN sözlükle terim örtüşmesi kullanılır.
"""
from __future__ import annotations

import asyncio
import re

from rapidfuzz import fuzz

from . import identity
from .text import LANG_NAMES, _tr_lookup, content_tokens, detect_language, doi_key, fold, name_score, title_key

SOURCE_PRIORITY = {"openalex": 0, "crossref": 1, "yok": 2, "trdizin": 3, "tez": 4, "openaire": 5, "orcid": 6,
                   "scholar": 7}

def _translate(tokens: list[str]) -> set[str]:
    """Köklenmiş tokenları ortak İngilizce uzaya taşır (TR kökü → EN terim)."""
    return {_tr_lookup(t) or t for t in tokens}


class _UF:
    def __init__(self, n):
        self.p = list(range(n))

    def find(self, x):
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def union(self, a, b):
        self.p[self.find(a)] = self.find(b)


def _coauthor_overlap(a: dict, b: dict, subject: str) -> int:
    na = {fold(x).split()[-1] for x in a["authors"] if x and name_score(subject, x) < 0.75 and fold(x)}
    nb = {fold(x).split()[-1] for x in b["authors"] if x and name_score(subject, x) < 0.75 and fold(x)}
    return len(na & nb)


# Kişiyi adıyla arayan kaynaklar: kayıtta ORCID yoksa eşleşme yalnız ada dayanır (adaş riski).
NAME_SEARCHED = {"openaire", "trdizin"}
# Kişinin kendisinin girdiği ya da ORCID kimliğiyle süzülen kaynaklar.
IDENTITY = {"yok", "orcid", "crossref", "wos"}


def drop_homonyms(papers: list[dict], subject: str) -> tuple[list[dict], list[dict]]:
    """Adaşların yayınlarını ayıklar: (kalanlar, çıkarılanlar).

    OpenAIRE ve TR Dizin kişiyi adıyla arar. Yaygın bir adda ("Murat Şimşek") başka alanlardaki adaşların makale ve
    tezleri de gelir. Yalnız bu kaynaklarda bulunan ve ORCID ile doğrulanmamış kayıt "ada dayalı"dır; kimliği belli
    kaynaklardan (YÖK, ORCID, OpenAlex, Crossref…) gelenler "kesin"dir. Ada dayalı bir kayıt, kesin kayıtlarla ortak
    yazar ya da aynı dergi/yayın yeri paylaşıyorsa desteklenmiş sayılır.

    Ada dayalı kayıtların yarısından azı destekleniyorsa ad yaygındır: desteklenmeyenler çıkarılır. Çoğu
    destekleniyorsa (nadir ad) hiçbirine dokunulmaz; kesin kayıt azsa (5'ten az) karar verilemez, yine dokunulmaz."""
    # Kişinin kendi beyanına dayanan kayıtlar (YÖK, ORCID, ORCID ile süzülen Crossref, WoS) varsa "kesin" yalnız onlardır:
    # OpenAlex ve Scholar da adaşları tek yazar profilinde birleştirebiliyor, o yüzden bu durumda onlar da sınanır.
    hard = [p for p in papers if set(p.get("sources") or []) & IDENTITY or p.get("orcid_match")]
    loose_sources = NAME_SEARCHED | ({"openalex", "scholar", "tez"} if len(hard) >= 5 else set())
    def named(p):
        return set(p.get("sources") or []) <= loose_sources and not p.get("orcid_match")
    sure = [p for p in papers if not named(p)]
    loose = [p for p in papers if named(p)]
    if len(sure) < 5 or len(loose) < 5:
        return papers, []
    def others(p):
        return {fold(x).split()[-1] for x in p.get("authors") or [] if x and fold(x) and name_score(subject, x) < 0.75}
    coauthors = set().union(*(others(p) for p in sure))
    venues = {fold(p.get("venue") or "") for p in sure} - {""}
    backed = [p for p in loose if others(p) & coauthors or fold(p.get("venue") or "") in venues]
    if len(backed) * 2 >= len(loose):
        return papers, []
    keep = {id(p) for p in backed}
    return [p for p in papers if not named(p) or id(p) in keep], [p for p in loose if id(p) not in keep]


def _degree(text: str) -> str:
    """Graduate level written in a thesis type or an education row; empty for bachelor and unknown values."""
    t = fold(text or "")
    if "tezsiz" in t:
        return ""
    if "yeterlik" in t or "uzmanl" in t:
        return "art" if "yeterlik" in t else "medical"
    if "doktora" in t:
        return "phd"
    return "master" if "yuksek lisans" in t else ""


def _years(text) -> list[int]:
    return [int(y) for y in re.findall(r"(?:19|20)\d{2}", str(text or ""))]


def _thesis_key(title: str) -> str:
    return title_key(re.sub(r"^\s*tez ad[ıi]\s*:\s*", "", str(title or ""), flags=re.I))


def _same_title(a: str, b: str) -> bool:
    return bool(a and b) and (a == b or fuzz.ratio(a, b) >= 88)


def _same_place(a: str, b: str) -> bool:
    a, b = fold(a or ""), fold(b or "")
    return bool(a and b) and (a in b or b in a)


def _card_titles(card: dict) -> list[str]:
    return [k for k in (_thesis_key(card.get("title")), _thesis_key(card.get("alt_title"))) if k]


def own_theses(cards: list[dict], education: list[dict] | None, fields: set[str] = frozenset()) -> list[dict]:
    """Theses that belong to the person, among those found by author name.

    A degree yields one thesis. A thesis title written in the YÖK education row settles that degree. A degree left
    open takes a thesis only when level, university and graduation year agree; among several candidates the one whose
    subject matches the department is taken, and none if that does not single one out."""
    rows = [e for e in education or [] if isinstance(e, dict)]
    if not rows:
        # No degree to compare with: only theses in the person's field, and one for each degree.
        near = [c for c in cards if identity.fits(set(fields), identity.fields_of(c.get("subject"))) is not False]
        levels = [_degree(c.get("type")) for c in near]
        return near if len(cards) <= 3 and len(set(levels)) == len(levels) else []
    keep, open_rows = set(), []
    for e in rows:
        note = _thesis_key(e.get("note"))
        hit = next((i for i, c in enumerate(cards) if i not in keep and any(_same_title(note, t) for t in _card_titles(c))), None)
        if hit is not None:
            keep.add(hit)
        elif _degree(e.get("role")):
            open_rows.append(e)
    for e in open_rows:
        level, years = _degree(e.get("role")), _years(e.get("period"))
        def fits(c):
            year = (_years(c.get("year")) or [0])[0]
            if _degree(c.get("type")) not in ("", level) or not _same_place(c.get("university"), e.get("place")):
                return False
            if not years or not year:
                return True
            return abs(year - years[-1]) <= 1 if len(years) > 1 else year >= years[0]
        found = [i for i, c in enumerate(cards) if i not in keep and fits(c)]
        unit = set(fold(e.get("unit") or "").split())
        if unit:
            related = [i for i in found if not cards[i].get("subject") or unit & (set(fold(cards[i]["subject"]).split()) - _SUBJECT_NOISE)]
            found = related
        if len(found) == 1:
            keep.add(found[0])
    return [c for i, c in enumerate(cards) if i in keep]


_SUBJECT_NOISE = set("ve ile bilim bilimi bilimleri muhendisligi muhendislik teknoloji teknolojisi".split())
_WIDE_SUBJECTS = {"bilim ve teknoloji", "muhendislik bilimleri"}


def advised_theses(cards: list[dict], yok: dict, institution: str = "", fields: set[str] = frozenset()) -> list[dict]:
    """Theses that the person supervised, among those found by supervisor name.

    The list in the person's own YÖK profile settles its theses. Any other thesis must come from a university where
    the person worked in that year, and share a subject with the settled ones when there are any."""
    listed = (yok.get("sections") or {}).get("theses") or []
    titles = [k for k in (_thesis_key(t.get("title") or t.get("Tez Adı")) for t in listed) if k]
    jobs = [c for c in yok.get("career") or [] if isinstance(c, dict) and c.get("place")]
    if not titles and not jobs:  # nothing from YÖK: a supervisor of another field is somebody else
        cards = [c for c in cards if identity.fits(set(fields), identity.fields_of(c.get("subject"))) is not False]
        if not institution:
            return cards
    exact = set(titles)
    sure = {i for i, c in enumerate(cards) if any(t in exact or any(_same_title(t, k) for k in titles) for t in _card_titles(c))}
    def subjects(c):
        return {fold(x) for x in str(c.get("subject") or "").split(";")} - _WIDE_SUBJECTS - {""}
    known = set().union(*(subjects(cards[i]) for i in sure))
    def fits(c):
        spans = [_years(j.get("period")) for j in jobs if _same_place(c.get("university"), j["place"])]
        if not spans:
            # No employment record at this university: only the current institution counts, and only without a history.
            if jobs or not _same_place(c.get("university"), institution):
                return False
        year = (_years(c.get("year")) or [0])[0]
        if year and spans and all(spans):
            if year < min(s[0] for s in spans) or all(len(s) > 1 for s in spans) and year > max(s[-1] for s in spans) + 2:
                return False
        return not known or not subjects(c) or bool(known & subjects(c))
    return [c for i, c in enumerate(cards) if i in sure or fits(c)]


def drop_foreign_theses(papers: list[dict], education: list[dict] | None) -> tuple[list[dict], list[dict]]:
    """Removes theses of namesakes from the publication list: (kept, removed). Only records known by name alone
    (thesis centre, with or without OpenAIRE) are examined; see own_theses for the rule."""
    theses = [p for p in papers if "tez" in (p.get("sources") or []) and set(p["sources"]) <= {"tez", "openaire"} and not p.get("orcid_match")]
    if not theses:
        return papers, []
    cards = [{"title": p.get("title"), "year": p.get("year"), "type": " ".join(map(str, p.get("labels") or [])),
              "university": p.get("venue"), "subject": p.get("subject"), "paper": p} for p in theses]
    mine = {id(c["paper"]) for c in own_theses(cards, education)}
    gone = [p for p in theses if id(p) not in mine]
    drop = {id(p) for p in gone}
    return [p for p in papers if id(p) not in drop], gone


def absorb(current: dict, record: dict) -> None:
    """Fills what the kept publication lacks from another record of the same work."""
    for field in ("doi", "venue", "issn", "abstract", "year", "date", "url", "type", "authors", "yok_context", "orgs", "wos", "jcr", "scopus", "yok_entries"):
        if not current.get(field) and record.get(field):
            current[field] = record[field]
            if field == "abstract":
                current["abstract_source"] = record.get("abstract_source") or record.get("source", "")
                current["abstract_url"] = record.get("abstract_url") or record.get("url", "")
    identity.join(current, record)
    if record.get("orcid_match"):
        current["orcid_match"] = True
    current["sources"] = list(dict.fromkeys(s for s in [
        *(current.get("sources") or [current.get("source")]),
        *(record.get("sources") or [record.get("source")])] if s))
    for field in ("labels", "languages", "language_names"):
        current[field] = list(dict.fromkeys([*(current.get(field) or []), *(record.get(field) or [])]))
    variants = current.setdefault("variants", [])
    seen = {(v.get("title"), v.get("source")) for v in variants}
    variants.extend(v for v in record.get("variants") or [] if (v.get("title"), v.get("source")) not in seen)


def absorb_citations(current: dict, record: dict) -> None:
    source = record.get("source")
    citations = dict(record.get("citations_by_source") or {})
    if source and len(record.get("sources") or [source]) == 1 and isinstance(record.get("citations"), int):
        citations[source] = record["citations"]
    if citations:
        current.setdefault("citations_by_source", {}).update(citations)
        # Diğer kaynakların önceki sayıları da korunur.
        current["citations"] = max(current.get("citations") or 0, *current["citations_by_source"].values())
    current["verified"] = len(current.get("sources") or []) > 1 or bool(current.get("verified"))


def _work_kind(paper: dict) -> str:
    kind = paper.get("type") or ""
    return {"journal-article": "article", "review": "article", "proceedings": "conference-paper",
            "proceedings-article": "conference-paper"}.get(kind, kind)


def _same_work(a: dict, b: dict) -> bool:
    """For two rows with the same title. A talk and the article made from it stay apart, and so do two YÖK entries."""
    ka, kb = _work_kind(a), _work_kind(b)
    if ka and kb and ka != kb:
        return False
    if a.get("year") and b.get("year") and a["year"] != b["year"]:
        return False
    da, db = doi_key(a.get("doi")), doi_key(b.get("doi"))
    if da and db and da != db and not da.startswith(db + ".") and not db.startswith(da + "."):
        return False  # "10.x/journal.1158" is the volume of "10.x/journal.1158.165"
    ids = [str(p.get("source_id") or "") for p in (a, b)]
    if a.get("source") == b.get("source") == "yok" and ids[0] != ids[1] and ids[0].isdigit() == ids[1].isdigit():
        return False  # both from the same YÖK list: the person entered two works (old and new lists number them differently)
    return True


def merge_same_works(result: dict) -> int:
    """Joins rows of one work that earlier refreshes left side by side; the older row keeps its id."""
    papers = result.get("publications") or []
    groups: dict[str, list[dict]] = {}
    for paper in papers:
        key = title_key(paper.get("title") or "")
        if len(key) >= 25 and len(key.split()) >= 4:  # "Editorial", "Book review" are not one work
            groups.setdefault(key, []).append(paper)
    gone: set[int] = set()
    for rows in groups.values():
        if len(rows) < 2:
            continue
        # Rows with a year and a type first, so a bare row joins the work it fits
        rows.sort(key=lambda p: (not p.get("year"), not p.get("type"), int(re.sub(r"\D", "", p.get("id") or "") or 0)))
        kept: list[list[dict]] = []
        for row in rows:
            fits = [members for members in kept if all(_same_work(m, row) for m in members)]
            if len(fits) == 1:
                fits[0].append(row)
            else:
                kept.append([row])
        for members in kept:
            main = members[0]
            for row in members[1:]:
                gone.add(id(row))
                absorb(main, row)
                absorb_citations(main, row)
                counts = [c for c in (main.get("citations"), row.get("citations")) if isinstance(c, int)]
                main["citations"] = max(counts) if counts else None
                if len(row.get("authors") or []) > len(main.get("authors") or []):
                    main["authors"] = row["authors"]
                if row.get("orcid_match"):
                    main["orcid_match"] = True
                main["is_new"] = bool(main.get("is_new") and row.get("is_new"))
    if gone:
        result["publications"] = [p for p in papers if id(p) not in gone]
        by_source: dict[str, int] = {}
        for paper in result["publications"]:
            for source in set(paper.get("sources") or []):
                by_source[source] = by_source.get(source, 0) + 1
        result.update(unique_count=len(result["publications"]), by_source=by_source)
    return len(gone)


def clean_theses(result: dict) -> dict:
    """Applies the thesis rules to a stored profile, so records saved before the rules are corrected when read."""
    profile = result.get("profile") if isinstance(result, dict) else None
    yok = (profile or {}).get("yok") or {}
    tez = yok.get("tez_merkezi")
    if isinstance(tez, dict):
        mine = identity.person_fields(str(profile.get("department") or ""), yok, str(profile.get("field") or ""))
        tez["own"] = own_theses(tez.get("own") or [], yok.get("education"), mine)
        tez["advised"] = advised_theses(tez.get("advised") or [], yok, str(profile.get("institution") or ""), mine)
    papers = result.get("publications") if isinstance(result, dict) else None
    if papers and yok.get("education"):
        # The subject is stored only on the thesis card: a listed thesis stays if its card stayed.
        own = {k for c in (tez or {}).get("own") or [] for k in _card_titles(c)}
        _, gone = drop_foreign_theses(papers, yok["education"])
        if isinstance(tez, dict):
            gone = [p for p in papers if "tez" in (p.get("sources") or []) and set(p["sources"]) <= {"tez", "openaire"}
                    and not p.get("orcid_match") and _thesis_key(p.get("title")) not in own]
        if gone:
            drop = {id(p) for p in gone}
            result["publications"] = [p for p in papers if id(p) not in drop]
            if result.get("unique_count") == len(papers):
                result["unique_count"] = len(result["publications"])
    return result


def _close_titles(a: str, b: str) -> bool:
    """Shared words alone are not enough: "X cycle" and "X in Africa" are two papers. The whole title must be
    close, or one title must be the start of the other (a source that leaves out the subtitle)."""
    if fuzz.token_set_ratio(a, b) < 92:
        return False
    return fuzz.token_sort_ratio(a, b) >= 85 or a.startswith(b) or b.startswith(a)


async def resolve(records: list[dict], subject: str, llm=None, log=None) -> tuple[list[dict], dict]:
    recs = [r for r in records if r.get("title") and len(r["title"]) > 5]
    for r in recs:
        r["lang"], r["lang_conf"] = detect_language(r["title"], r.get("abstract", ""))
    n = len(recs)
    uf = _UF(n)
    stats = {"doi": 0, "exact": 0, "fuzzy": 0, "cross_lang": 0, "llm_checked": 0}

    by_doi, by_title = {}, {}
    for i, r in enumerate(recs):
        if r["doi"]:
            if r["doi"] in by_doi:
                uf.union(i, by_doi[r["doi"]])
                stats["doi"] += 1
            by_doi.setdefault(r["doi"], i)
        k = title_key(r["title"])
        if k in by_title:
            if uf.find(i) != uf.find(by_title[k]):
                stats["exact"] += 1
            uf.union(i, by_title[k])
        by_title.setdefault(k, i)

    # Bloklama: yıl kovası (±1). Bilinmeyen yıl her bloğa aday.
    pending_llm = []
    for i in range(n):
        for j in range(i + 1, n):
            if uf.find(i) == uf.find(j):
                continue
            a, b = recs[i], recs[j]
            if a["doi"] and b["doi"] and a["doi"] != b["doi"]:
                continue  # farklı DOI asla birleşmez
            if a["year"] and b["year"] and abs(a["year"] - b["year"]) > 1:
                continue
            if _close_titles(title_key(a["title"]), title_key(b["title"])) and \
                    abs(len(a["title"]) - len(b["title"])) < 0.4 * max(len(a["title"]), len(b["title"])):
                uf.union(i, j)
                stats["fuzzy"] += 1
                continue
            if {a["lang"], b["lang"]} == {"tr", "en"} and a["year"] and a["year"] == b["year"]:
                shared = _coauthor_overlap(a, b, subject)
                same_venue = a["venue"] and fold(a["venue"]) == fold(b["venue"])
                if shared or same_venue:
                    ta, tb = _translate(content_tokens(a["title"])), _translate(content_tokens(b["title"]))
                    jacc = len(ta & tb) / max(1, len(ta | tb))
                    pending_llm.append((i, j, jacc))

    if pending_llm:
        pending_llm = pending_llm[:25]

        async def judge(i, j):
            if llm is None or not llm.available:
                return None
            data = await llm.json(
                "İki yayın başlığı veriliyor. Biri diğerinin farklı dildeki (TR/EN) karşılığı mı, yani AYNI çalışma mı?\n"
                f"A ({recs[i]['year']}, {recs[i]['venue']}): {recs[i]['title']}\n"
                f"B ({recs[j]['year']}, {recs[j]['venue']}): {recs[j]['title']}\n"
                'JSON: {"same": true/false, "reason": "kısa"}',
                {"type": "object", "properties": {"same": {"type": "boolean"}, "reason": {"type": "string"}},
                 "required": ["same"]}, timeout=40, fast=True)
            return bool(data and data.get("same"))

        # Çiftler birbirinden bağımsız: sırayla değil aynı anda sorulur (LLM eşzamanlılığı llm.py'de sınırlı).
        verdicts = await asyncio.gather(*(judge(i, j) for i, j, _ in pending_llm), return_exceptions=True)
        for (i, j, jacc), verdict in zip(pending_llm, verdicts):
            if isinstance(verdict, bool):
                stats["llm_checked"] += 1
            else:
                verdict = jacc >= 0.5
            if verdict:
                uf.union(i, j)
                stats["cross_lang"] += 1

    clusters: dict[int, list[dict]] = {}
    for i, r in enumerate(recs):
        clusters.setdefault(uf.find(i), []).append(r)

    papers = []
    for members in clusters.values():
        members.sort(key=lambda r: (SOURCE_PRIORITY.get(r["source"], 9), -len(r.get("abstract") or "")))
        best = dict(members[0])
        if best.get("abstract"):
            best.setdefault("abstract_source", best.get("source", ""))
            best.setdefault("abstract_url", best.get("url", ""))
        for m in members[1:]:
            identity.join(best, m)
            for key in ("doi", "venue", "issn", "abstract", "year", "url"):
                if not best.get(key) and m.get(key):
                    best[key] = m[key]
                    if key == "abstract":
                        best["abstract_source"] = m.get("abstract_source") or m.get("source", "")
                        best["abstract_url"] = m.get("abstract_url") or m.get("url", "")
            if len(m.get("authors") or []) > len(best.get("authors") or []):
                best["authors"] = m["authors"]
        # En ayrıntılı tarih (gün > ay); yılı birleşik kaydın yılıyla uyuşmalı
        dates = [m["date"] for m in members if m.get("date") and (not best.get("year") or m["date"][:4] == str(best["year"]))]
        best["date"] = max(dates, key=len) if dates else ""
        cites = [m["citations"] for m in members if isinstance(m.get("citations"), int)]
        best["citations"] = max(cites) if cites else None
        books = {m.get("source_id") for m in members if m["source"] == "yok" and m.get("type") == "book"}
        if len(books) > 1:  # chapters of one book: YÖK lists each under the name of the book
            best["yok_entries"] = len(books)
        best["sources"] = sorted({m["source"] for m in members}, key=lambda s: SOURCE_PRIORITY.get(s, 9))
        yok_context = next((m["yok_context"] for m in members if m.get("yok_context")), None)
        if yok_context:
            best["yok_context"] = yok_context
        variants, seen = [], set()
        for m in members:
            k = title_key(m["title"])
            if k not in seen:
                seen.add(k)
                variants.append({"title": m["title"], "lang": m["lang"], "source": m["source"]})
        best["variants"] = variants
        best["languages"] = sorted({v["lang"] for v in variants})
        best["language_names"] = [LANG_NAMES.get(x, x) for x in best["languages"]]
        best["labels"] = sorted({lab for m in members for lab in (m.get("labels") or [])})[:6]
        sdgs = {g["name"]: g for m in members for g in (m.get("sdgs") or []) if isinstance(g, dict) and g.get("name")}
        if sdgs:
            best["sdgs"] = list(sdgs.values())
        orgs = {(o.get("name"), o.get("type")): o for m in members for o in (m.get("orgs") or [])}
        if orgs:
            best["orgs"] = list(orgs.values())
        if any(m.get("orcid_match") for m in members):
            best["orcid_match"] = True
        papers.append(best)

    papers, dropped = drop_homonyms(papers, subject)
    stats["homonym_dropped"] = len(dropped)
    stats["dropped_rows"] = dropped  # taken out of the stats by the caller
    if dropped and log:
        await log("dedup", "running", f"Adaş ayıklama: yalnız ada göre eşleşen ve kişinin diğer yayınlarıyla ortak yazarı ya da "
                                      f"dergisi olmayan {len(dropped)} kayıt çıkarıldı (ör. {dropped[0]['title'][:70]}).")

    papers.sort(key=lambda p: (-(p["year"] or 0), p["title"]))
    for idx, p in enumerate(papers, 1):
        p["id"] = f"P{idx}"
    stats.update({"raw": len(records), "unique": len(papers)})
    return papers, stats
