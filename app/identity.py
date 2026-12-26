"""Whose publication is it? Keeps the work of namesakes out of a person's record.

Sources that are searched by name return every person with that name, and two people with one name can even work at the
same university. A row found by name alone therefore needs evidence: a workplace, a co-author or a field that fits.
When there is no evidence the row is left out: a missing publication is better than somebody else's."""
from __future__ import annotations

import re

import httpx

from .config import OPENALEX_PARAMS, USER_AGENT
from .text import fold, name_score, name_tokens, title_key

ENG, SCI, LIFE, HEALTH, SOCIAL, ARTS = "eng", "sci", "life", "health", "social", "arts"

# Words of departments, thesis subjects and index categories -> broad fields. All matching lines are added together.
_WORDS = [(re.compile(rx), set(groups.split())) for rx, groups in (
    (r"muhendis|teknoloji|makine|elektr|insaat|mekatron|otomotiv|otomasyon|robot|enerji|metal|malzeme|tekstil|savunma|ucak|uzay|motorlu|polimer|nanotek", "eng sci"),
    (r"bilgisayar|yazilim|yapay zeka|bilisim|veri (bilimi|muhendis|tabani)|enformasyon|computer|software", "eng sci"),
    (r"endustri (ve endustri )?muhendis|sistem muhendis|yonetim bilisim|lojistik|ulastirma|trafik|denizcilik|pilotaj|havacilik yonet|ekonometri|istatistik", "eng sci social"),
    (r"\bfizik\b|kimya|matematik|jeoloj|jeofiz|astronom|harita|maden|petrol|nukleer|akustik|physics|chemi|mathem", "sci eng"),
    (r"kimya|biyofizik|biyomuhendis|biyomedikal|nanotip", "life health"),
    (r"biyoloj|genetik|biyotek|moleku|biyokimya|mikrobiyol|ekoloji|entomoloji|biolog", "life health sci"),
    (r"cevre|ecolog|environment", "sci life eng"),
    (r"ziraat|tarim|tarla|bahce|bitki|toprak|hayvan|zootekni|orman|su urun|balik|gida|peyzaj|agricul", "life sci eng"),
    (r"veteriner|gida|gastronomi|beslenme|mutfak", "life health"),
    (r"\btip\b|tibbi|cerrah|klinik|hemsire|ebelik|saglik|dis hekim|discilik|eczac|farmako|fizyoterapi|rehabilitasyon|terapi|odyoloji|patoloji|onkoloji|"
     r"kardiyo|noroloji|nefroloji|hastalik|hastane|fizyoloji|anatomi|dermato|radyoloji|pediatri|psikiyatri|gerontoloji|acil|medicin|nursing|health", "health life"),
    (r"hemsire|ebelik|saglik yonet|halk sagligi|sosyal hizmet|cocuk|psikolog|spor|antrenor|rekreasyon|egzersiz|odyoloji|konusma|gerontoloji|psycholog", "social health"),
    (r"iktisat|isletme|ekonomi|maliye|finans|banka|sigorta|muhasebe|vergi|pazarlama|ticaret|yonetim|girisim|hukuk|siyas|uluslararasi|kamu|sosyolo|sosyal|"
     r"antropolo|cografya|iletisim|gazeteci|halkla iliski|reklam|medya|turizm|otel|seyahat|sekreter|calisma ekonomisi|insan kaynak|demografi|egitim|ogretmen|"
     r"econom|business|\blaw\b|politic|social|education", "social"),
    (r"egitim|sosyal|iletisim|turizm|gastronomi|siyas|cografya|hukuk|antropolo|medya|halkla iliski", "arts"),
    (r"cografya", "sci life"),
    (r"tarih|edebiyat|\bdil\b|\bdili\b|dilleri|dilbilim|filoloji|felsefe|ilahiyat|islam|\bdin\b|arkeoloji|sanat|muzik|resim|heykel|grafik|seramik|tiyatro|sahne|"
     r"sinema|televizyon|tercuman|animasyon|fotograf|calgi|humanit|histor", "arts social"),
    (r"mimar|sehir|tasarim|kentsel", "eng sci arts social"),
)]
# OpenAlex field number -> broad fields
_OPENALEX = {11: "life", 12: "arts", 13: "life health", 14: "social", 15: "eng sci", 16: "sci", 17: "eng", 18: "social eng sci",
             19: "sci eng", 20: "social", 21: "eng sci", 22: "eng", 23: "sci life eng", 24: "life health", 25: "eng sci", 26: "sci eng",
             27: "health", 28: "health life", 29: "health", 30: "health life", 31: "sci eng", 32: "social health", 33: "social",
             34: "life health", 35: "health", 36: "health"}
_FOS = {"01": "sci", "0106": "life health", "0105": "sci life eng", "02": "eng sci", "03": "health life", "04": "life", "05": "social",
        "06": "arts social"}


def fields_of(*texts) -> set[str]:
    """Broad fields named in department names, thesis subjects and the like; empty when nothing is recognised."""
    out: set[str] = set()
    for text in texts:
        t = fold(str(text or ""))
        for rx, groups in _WORDS:
            if t and rx.search(t):
                out |= groups
    return out


def topic_fields(topics) -> set[str]:
    out: set[str] = set()
    for t in topics or []:
        number = str(((t or {}).get("field") or {}).get("id") or "").rsplit("/", 1)[-1]
        out |= set(_OPENALEX.get(int(number), "").split()) if number.isdigit() else set()
    return out


def fos_fields(subjects) -> set[str]:
    """OECD fields of science as OpenAIRE writes them: "0106 biological sciences"."""
    out: set[str] = set()
    for s in subjects or []:
        s = (s or {}).get("subject") or {}
        if s.get("scheme") == "FOS" and (m := re.match(r"\d+", s.get("value") or "")):
            out |= set((_FOS.get(m[0][:4]) or _FOS.get(m[0][:2]) or "").split())
    return out


def evidence(at=(), fields=(), orcid: str = "", near=()) -> dict | None:
    """What a source says about the person on one work: own workplace, field, own ORCID, workplaces of all authors."""
    out = {"at": [str(x)[:140] for x in dict.fromkeys(at) if x][:4], "near": [str(x)[:140] for x in dict.fromkeys(near) if x][:6],
           "fields": sorted(fields), "orcid": (orcid or "").rsplit("/", 1)[-1]}
    return {k: v for k, v in out.items() if v} or None


def join(current: dict, record: dict) -> None:
    """Adds the evidence of another record of the same work."""
    other = record.get("own")
    if not other or other is current.get("own"):
        return
    mine = dict(current.get("own") or {})
    for key in ("at", "near", "fields"):
        if values := list(dict.fromkeys([*(mine.get(key) or []), *(other.get(key) or [])])):
            mine[key] = values
    if other.get("orcid"):
        mine.setdefault("orcid", other["orcid"])
    current["own"] = mine


# ------------------------------------------------------------------ the person
_PLACE_WORDS = {"technical": "teknik", "technology": "teknoloji", "science": "bilim", "sciences": "bilimleri", "health": "saglik"}
_PLACE_NOISE = set("universitesi universite university univ of the ve and vakif foundation tc t c".split())
_CITIES = set("istanbul ankara izmir bursa antalya konya adana gaziantep eskisehir kayseri".split())


def _place(name: str) -> frozenset:
    return frozenset(_PLACE_WORDS.get(w, w) for w in fold(name).split() if w not in _PLACE_NOISE)


def _is_school(name: str) -> bool:
    return "univers" in fold(name)


def same_school(known: str, seen: str) -> bool:
    """One university, written in Turkish or English, alone or inside an address line."""
    a, b = _place(known), _place(seen)
    if not a or not b or not _is_school(known):
        return False
    if a == b:
        return True
    if not _is_school(seen):
        return False
    # "İhsan Doğramacı Bilkent" / "Bilkent"; a bare city is not enough: "İstanbul" is not "İstanbul Teknik".
    small, large = sorted((a, b), key=len)
    if small <= large and not small <= _CITIES:
        return len(large) - len(small) <= 2 or fold(known) in fold(seen)
    return bool(fold(known)) and f" {fold(known)} " in f" {fold(seen)} "


def person_fields(department: str = "", yok: dict | None = None, field: str = "") -> set[str]:
    yok = yok or {}
    path = [x for x in yok.get("path") or [] if x]
    own = fields_of(department, *path[2:], yok.get("area"), yok.get("field"), field)
    return own or fields_of(*path[1:2])  # the faculty is wide ("Fen Edebiyat"): used only when nothing else is known


def places_of(institution: str, yok: dict | None) -> list[str]:
    yok = yok or {}
    rows = [x.get("place") for x in [*(yok.get("career") or []), *(yok.get("education") or [])] if isinstance(x, dict)]
    return [p for p in dict.fromkeys([institution, *rows]) if p]


def trusted_orcid(profile) -> str:
    """The ORCID when YÖK or the university gave it; "" when it only came with an author record chosen by name."""
    orcid = (profile.links.get("orcid") or "").upper()
    if not orcid:
        return ""
    good = {"yok", "university", "institution", "user"}
    if any(o["field"] == "orcid" and o["source"] in good and str(o["value"]).upper() == orcid for o in profile.observations):
        return orcid
    saved = (profile.verification or {}).get("orcid") or {}
    if set(saved.get("sources") or []) & good and str(saved.get("value") or "").upper() in ("", orcid):
        return orcid
    return ""


def fits(own: set[str], other: set[str]) -> bool | None:
    """True: a shared field, False: none in common, None: one side is unknown."""
    return bool(own & other) if own and other else None


# ------------------------------------------------------------------ judging the rows
_LISTED = {"yok", "wos", "scopus"}  # the person's own list, or an index opened by the person's own id
_BY_ORCID = {"orcid", "crossref"}
_NOT_A_JOURNAL = re.compile(r"arxiv|zenodo|ssrn|unpublished|research ?square|preprint|enstitusu|universit|cern|elsevier|springer|proceedings")
_COMMON: dict[str, tuple[int, list[set[str]]]] = {}


async def _namesakes(name: str) -> tuple[int, list[set[str]]] | None:
    """(different ORCIDs, fields of each author record) among the OpenAlex authors with exactly this name; None: no answer."""
    key = " ".join(sorted(name_tokens(name)))
    if key in _COMMON:
        return _COMMON[key]
    try:
        async with httpx.AsyncClient(timeout=20, headers={"User-Agent": USER_AGENT}) as client:
            r = await client.get("https://api.openalex.org/authors", params={
                "search": name, "per-page": 50, "select": "id,display_name,orcid,works_count,topics", **OPENALEX_PARAMS})
        if r.status_code != 200:
            return None
        rows = [a for a in r.json().get("results") or [] if " ".join(sorted(name_tokens(a.get("display_name") or ""))) == key]
    except (httpx.HTTPError, ValueError):
        return None
    _COMMON[key] = (len({a["orcid"] for a in rows if a.get("orcid")}), [topic_fields((a.get("topics") or [])[:5]) for a in rows])
    return _COMMON[key]


def _coauthors(paper: dict, name: str) -> set[tuple[str, str]]:
    out = set()
    for author in paper.get("authors") or []:
        text = str(author or "")
        if name_score(name, text) >= 0.75:
            continue
        words = fold(" ".join(reversed(text.split(",", 1)))).split()  # "Surname, Given" -> "Given Surname"
        if len(words) > 1:
            out.add((words[-1], words[0][0]))
    return out


async def settle(papers: list[dict], profile) -> tuple[list[dict], list[dict]]:
    """(kept, removed). Only rows that rest on the name are judged; see the module text for the rule."""
    name, yok = profile.name or profile.query_name, profile.yok or {}
    orcid = trusted_orcid(profile)
    mine = person_fields(profile.get("department", "") or "", yok, str(profile.get("field", "") or ""))
    places = places_of(profile.get("institution", "") or "", yok)

    def certain(p: dict) -> bool:
        sources = set(p.get("sources") or [p.get("source")])
        if p.get("user_confirmed") or sources & _LISTED or (p.get("orcid_match") and (orcid or "scholar" in sources)):
            return True
        # Rows saved before the evidence existed came from the author record of this ORCID.
        by_author = "openalex" in sources and (not p.get("own") or str(p["own"].get("orcid") or "").upper() == orcid)
        return bool(orcid) and bool(sources & _BY_ORCID or by_author)

    sure = [p for p in papers if certain(p)]
    ids = {id(p) for p in sure}
    loose = [p for p in papers if id(p) not in ids]
    if not loose:
        return papers, []
    confirmed = bool(orcid) or len(sure) >= 5
    # What the certain works show about the person is added: earlier workplaces and second fields.
    seen: dict[str, int] = {}
    for p in sure:
        own = p.get("own") or {}
        places += [x for x in own.get("at") or [] if _is_school(x) and x not in places]
        for f in own.get("fields") or []:
            seen[f] = seen.get(f, 0) + 1
    if mine:
        mine = mine | {f for f, n in seen.items() if n >= max(2, len(sure) * .15)}

    own_ids = {orcid}

    def fit(p):
        return fits(mine, set((p.get("own") or {}).get("fields") or []))

    def other_person(p) -> bool:
        found = ((p.get("own") or {}).get("orcid") or "").upper()
        return bool(orcid and found and found not in own_ids)

    def at_home(p) -> bool:
        own = p.get("own") or {}
        if any(same_school(k, s) for k in places for s in own.get("at") or []):
            return fit(p) is not False
        # A workplace of some author of the work proves less: the field has to agree as well.
        return fit(p) is True and any(same_school(k, s) for k in places for s in own.get("near") or [])

    # Some people have opened two ORCIDs: another one is theirs when several of its works were written at their workplaces.
    second: dict[str, int] = {}
    for p in loose:
        found = ((p.get("own") or {}).get("orcid") or "").upper()
        if orcid and found and any(same_school(k, x) for k in places for x in (p["own"].get("at") or [])) and fit(p) is True:
            second[found] = second.get(found, 0) + 1
    own_ids |= {k for k, n in second.items() if n >= 3}
    # A namesake at the same university: most works written there are foreign to the department, so the place proves nothing.
    here = [fit(p) for p in loose if any(same_school(k, x) for k in places for x in (p.get("own") or {}).get("at") or [])]
    shared_desk = not confirmed and here.count(False) > here.count(True)
    venues = {v for p in sure if (v := fold(p.get("venue") or "")) and not _NOT_A_JOURNAL.search(v)}
    backed = {id(p) for p in loose if not other_person(p) and (not shared_desk and at_home(p) or fit(p) is not False and fold(p.get("venue") or "") in venues)}
    # People YÖK names as the person's co-authors; full names, because surname and initial alone meet by chance.
    team = {frozenset(name_tokens(c.get("name") or "")) for c in yok.get("collaborators") or [] if isinstance(c, dict)}
    # YÖK lists the person too, sometimes with a second given name.
    team = {t for t in team if len(t) > 1 and not t <= set(name_tokens(name)) and not set(name_tokens(name)) <= t}
    if team:
        backed |= {id(p) for p in loose if id(p) not in backed and not other_person(p) and fit(p) is not False
                   and any(frozenset(name_tokens(str(a or ""))) in team for a in p.get("authors") or [])}
    circle = {id(p): _coauthors(p, name) for p in papers}
    grew = True
    while grew:  # a co-author of a proven work proves the next one
        grew, known = False, [circle[id(p)] for p in papers if id(p) in ids or id(p) in backed]
        for p in loose:
            if id(p) in backed or other_person(p):
                continue
            need = 3 if len(p.get("authors") or []) >= 15 else 1  # large collaborations share surnames by chance
            if any(len(circle[id(p)] & c) >= need for c in known):
                backed.add(id(p))
                grew = True
    rest = [p for p in loose if id(p) not in backed]
    open_rows = [p for p in rest if not other_person(p) and fit(p) is not False]
    keep = ids | backed
    if open_rows:
        # Nothing for or against these: they stay only when the name points to a single person.
        against = len(rest) - len(open_rows)
        answer = await _namesakes(name)
        if answer is None:
            single = confirmed and against == 0
        else:
            orcids, fields = answer
            strangers = sum(fits(mine, f) is False for f in fields)  # one split record in another field is not yet a person
            single = orcids <= 1 and strangers * 4 <= len(fields) and against * 4 <= len(loose)
        if single:
            agree = not mine or bool(fields) and not strangers and not against or sum(fit(p) is True for p in loose) * 2 >= len(loose)
            keep |= {id(p) for p in open_rows if confirmed or agree or fit(p) is True}
    gone = [p for p in papers if id(p) not in keep]
    for p in gone:
        p["why"] = "other" if other_person(p) or fit(p) is False else "unsure"
    return [p for p in papers if id(p) in keep], gone


def set_aside(result: dict, *rows) -> None:
    """Nothing is dropped silently: rows left out of the list are kept beside it, and the user can add them."""
    have = {title_key(p.get("title") or "") for p in result.get("publications") or []}
    out: dict[str, dict] = {}
    for p in [p for group in rows for p in group or []] + list(result.get("set_aside") or []):
        key = title_key(p.get("title") or "")
        if key and key not in have and key not in out:
            out[key] = {k: v for k, v in p.items() if k != "id"} | {"why": p.get("why") or "unsure", "key": key}
    result["set_aside"] = sorted(out.values(), key=lambda p: (p["why"] == "other", -(p.get("year") or 0)))


def move_paper(result: dict, key: str, mine: bool) -> dict | None:
    """The user's own decision: adds a row that was left out, or takes back one added this way."""
    papers, aside = result.setdefault("publications", []), result.get("set_aside") or []
    if mine:
        row = next((p for p in aside if p.get("key") == key), None)
        if row is None:
            return None
        aside.remove(row)
        last = max((int(m[1]) for p in papers if (m := re.fullmatch(r"P(\d+)", p.get("id") or ""))), default=0)
        # orcid_match keeps later clean-ups away from it
        row = {k: v for k, v in row.items() if k not in ("why", "key")} | {"id": f"P{last + 1}", "user_confirmed": True, "orcid_match": True, "own_key": key}
        papers.append(row)
        papers.sort(key=lambda p: -(p.get("year") or 0))
    else:
        row = next((p for p in papers if p.get("user_confirmed") and key in (p.get("own_key"), title_key(p.get("title") or ""))), None)
        if row is None:
            return None
        papers.remove(row)
        back = {k: v for k, v in row.items() if k not in ("user_confirmed", "orcid_match", "own_key")}
        set_aside(result, [back])
    result["unique_count"] = len(papers)
    counts: dict[str, int] = {}
    for p in papers:
        for s in p.get("sources") or []:
            counts[s] = counts.get(s, 0) + 1
    result["by_source"] = counts
    return row


async def clean(papers: list[dict], profile, meta: dict | None = None) -> tuple[list[dict], list[dict]]:
    """settle(), and the traces a stranger's author record left on the profile (ORCID, workplace, OpenAlex figures)."""
    scholar = (meta or {}).get("scholar") or {}
    if scholar.get("id") and scholar.get("mode") != "search" and f"user={scholar['id']}" in (profile.links.get("scholar") or ""):
        for p in papers:  # read from the person's own Scholar profile, not found by a name search
            if "scholar" in (p.get("sources") or []):
                p["orcid_match"] = True
    kept, gone = await settle(papers, profile)
    if gone and profile.links.get("orcid") and not trusted_orcid(profile) and not any(
            {"openalex", "orcid", "crossref"} & set(p.get("sources") or []) for p in kept):
        forget_author(profile, meta)
    titles = {fold(p.get("title") or "") for p in gone}
    tez = (profile.yok or {}).get("tez_merkezi")
    if isinstance(tez, dict) and tez.get("own"):
        tez["own"] = [c for c in tez["own"] if fold(c.get("title") or "") not in titles]
    return kept, gone


def forget_author(profile, meta: dict | None = None) -> None:
    profile.links.pop("orcid", None)
    profile.verification.pop("orcid", None)
    profile.observations[:] = [o for o in profile.observations if o["source"] != "openalex"]
    if meta:
        meta.pop("openalex", None)


# ------------------------------------------------------------------ links that carry a user name
_SLUG = {"avesis": re.compile(r"(https?://avesis\.[a-z0-9.-]+/)([^/?#\"'\s<>]+)", re.I),
         "researchgate": re.compile(r"(https?://(?:www\.)?researchgate\.net/profile/)([^/?#\"'\s<>]+)", re.I)}


def slug_fits(name: str, slug: str) -> bool:
    """Can this user name be the person's? "soz" and "ozs" for Sabri Öz; not "nsimsek", "sozlem" or "proxy"."""
    from urllib.parse import unquote
    words, tokens = fold(unquote(slug)).split(), name_tokens(name)
    text = re.sub(r"\d+$", "", "".join(words))
    if len(tokens) < 2 or not text:
        return False
    surnames = [tokens[-1]] + [t for t in tokens[1:-1] if len(t) >= 5]
    for surname in surnames:
        given = [t for t in tokens if t != surname]
        for rest in ([text[:-len(surname)]] if text.endswith(surname) else []) + ([text[len(surname):]] if text.startswith(surname) else []):
            if not rest:
                if len(surname) >= 5:
                    return True
            elif any(len(g) >= 3 and g in rest for g in given) or len(rest) <= 2 and {g[0] for g in given} & set(rest) \
                    or len(rest) == 3 and any(rest[0] == g[0] for g in given):
                return True
    return False


def own_link(kind: str, name: str, text: str) -> str:
    """The person's own AVESİS or ResearchGate address in a page or a saved link; "" when none, or more than one, fits."""
    found = {m[2].lower(): m[1] + m[2] for m in _SLUG[kind].finditer(text or "") if slug_fits(name, m[2])}
    return next(iter(found.values())) if len(found) == 1 else ""


def clean_links(profile: dict | None) -> None:
    """Corrects saved profiles: links taken from a staff list can belong to a colleague."""
    links = (profile or {}).get("links") or {}
    for kind in _SLUG:
        if links.get(kind):
            if own := own_link(kind, profile.get("name") or "", links[kind]):
                links[kind] = own
            else:
                links.pop(kind)
