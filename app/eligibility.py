"""Does the profile meet a university's appointment criteria?

The model only turns each condition of the document into a countable rule for the academic's department; the counting is
done here from the saved profile. A condition is "ok" or "miss" only when the profile can settle it; points, language
exams, years of service and anything the rule does not fully cover are left as "check".
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import re

from . import appointment, quartiles, shared_cache
from .academic_score import _low, _phd_year, _theses, _year, classify
from .config import ROOT
from .text import fold, name_score

METRICS = ["article", "conference", "book", "citation", "thesis", "project", "patent", "other"]
INDEXES = {"wos": "WoS (SCI/SSCI/AHCI) makalesi", "indexed": "indeksli makale", "trdizin": "TR Dizin makalesi", "q1": "Q1 makale", "q1q2": "Q1–Q2 makale", "any": "makale"}
NAMES = {"conference": "bildiri", "book": "kitap ya da bölüm", "citation": "atıf", "thesis": "tamamlanan tez", "project": "tamamlanan proje", "patent": "patent"}
WORDS = {"bir": 1, "iki": 2, "uc": 3, "dort": 4, "bes": 5, "alti": 6, "yedi": 7, "sekiz": 8, "dokuz": 9, "on": 10}
ALTERNATIVE = re.compile(r"yoksa|yerine|gerceklesmedigi|kabul edilir|olmazsa|ilave|ek baslica")


def next_title(title: str) -> str:
    t = fold(title)
    if t.startswith("prof") or t.startswith("doc"):
        return "prof"
    return "doc" if "ogr" in t and "uyesi" in t else "dr"


def _numbers(text: str) -> set[int]:
    out = {int(x) for x in re.findall(r"\d+", text)}
    for token in fold(text).split():
        out |= {n for w, n in WORDS.items() if token == w or (len(w) > 2 and token.startswith(w) and len(token) <= len(w) + 4)}
    return out


async def _rules(uid: str, title: str, items: list[dict], place: str, get_llm) -> list[dict] | None:
    """One {applies, complete, rules} per condition; None without a model. Kept per department, holds nothing personal."""
    texts = [f"{i}. {x['text']} [Belge: {x['quote']}]" for i, x in enumerate(items)]
    key = hashlib.sha1(json.dumps([fold(place), texts], ensure_ascii=False).encode()).hexdigest()[:12]
    path = ROOT / "data" / "extra" / f"kural-{uid}-{title}-{key}.json"
    if saved := await shared_cache.read_record(path):
        return saved["items"]
    llm = await get_llm()
    if not llm or not llm.available:
        return None
    rule = {"type": "object", "required": ["metric", "need"], "properties": {
        "metric": {"type": "string", "enum": METRICS}, "need": {"type": "integer"}, "index": {"type": "string", "enum": list(INDEXES)},
        "after": {"type": "string", "enum": ["any", "phd", "docent"]}, "first_author": {"type": "boolean"}, "leader": {"type": "boolean"}}}
    schema = {"type": "object", "required": ["items"], "properties": {"items": {"type": "array", "items": {
        "type": "object", "required": ["i", "applies", "complete", "rules"], "properties": {
            "i": {"type": "integer"}, "applies": {"type": "string", "enum": ["yes", "no", "unsure"]}, "complete": {"type": "boolean"},
            "rules": {"type": "array", "items": rule}}}}}}
    found = await llm.json(
        "Aşağıda bir üniversitenin atama koşulları numaralı verilmiş. Her koşulu sayılabilir kurallara çevir.\n"
        f"Adayın birimi: {place or 'bilinmiyor'}\n"
        "applies: koşul bu birim için geçerliyse yes, başka alan/fakülte içinse no, belli değilse unsure. Alan belirtmeyen koşul yes.\n"
        "metric: article, conference, book, citation, thesis (yönetilen tamamlanmış lisansüstü tez), project, patent; puan, yabancı dil, süre, belge, eser puanı ve listelenen "
        "eser kodları (A1, C1 gibi) için other.\nneed: koşulda yazan en az sayı. index (yalnız article): wos = SCI/SSCI/AHCI; indexed = ESCI, Scopus, TR Dizin ya da alan indeksi de kabul; "
        "trdizin; q1; q1q2; any.\nafter: 'doktora sonrası' phd, 'doçentlik sonrası' docent. first_author: birinci yazar şartı. leader: yürütücü şartı.\n"
        "Bir koşulda iki sayı varsa (en az 4 makale, en az 2'si birinci yazar) iki kural yaz. complete: kurallar koşulun TAMAMINI karşılıyorsa true, sayılmayan başka şart kalıyorsa false.\n\n"
        + "\n".join(texts), schema, timeout=90)
    by = {x["i"]: x for x in (found or {}).get("items") or [] if isinstance(x.get("i"), int)}
    if not by:
        return None
    out = []
    for i, item in enumerate(items):
        x = by.get(i) or {"applies": "unsure", "complete": False, "rules": []}
        stated = _numbers(item["quote"])
        rules = [r for r in x.get("rules") or [] if r.get("metric") in METRICS and r["metric"] != "other" and isinstance(r.get("need"), int) and r["need"] > 0 and r["need"] in stated]
        out.append({"applies": x.get("applies") if x.get("applies") in ("yes", "no") else "unsure", "rules": rules,
                    "complete": bool(x.get("complete")) and len(rules) == len(x.get("rules") or [])})
    await asyncio.to_thread(shared_cache.save_record, path, {"items": out})
    return out


def _profile(result: dict) -> dict:
    prof = result.get("profile") or {}
    yok, name = prof.get("yok") or {}, prof.get("name") or ""
    sections = yok.get("sections") or {}
    pubs = [p for p in result.get("publications") or [] if p.get("title")]
    quartiles.annotate(pubs)
    works, cites = [], 0
    for p in pubs:
        cites += int(p.get("citations") or 0) if str(p.get("citations") or "0").isdigit() else 0
        cat = classify(p)
        if not cat:
            continue
        labels, q = _low(" | ".join(map(str, p.get("labels") or []))), str((p.get("quartile") or {}).get("q") or "").upper()
        authors = [str(a) for a in p.get("authors") or []]
        scores = [name_score(name, a) for a in authors]
        works.append({"kind": "conference" if cat.startswith("conf") else "book" if cat.startswith(("book", "chapter")) else "article", "year": _year(p.get("year")), "q": q,
                      "wos": bool(p.get("wos") or re.search(r"\bsci\b|sci-exp|ssci|ahci|a&hci", labels)), "trdizin": "tr dizin" in labels or "tr dizi̇n" in labels or "ulakbim" in labels,
                      "indexed": bool(q or re.search(r"\bsci\b|sci-exp|ssci|ahci|a&hci|esci|scopus|alan endeks|tr di", labels)),
                      "first": (scores.index(max(scores)) == 0 if max(scores) >= .7 else None) if scores else None})
    docent = [_year(str(x.get("period") or "").split("-")[0]) for x in yok.get("career") or [] if fold(x.get("role") or "") in ("doc. dr.", "doc dr", "docent")]
    projects = []
    for x in sections.get("projects") or []:
        mine = next((part for part in re.split(r"[·,]", str(x.get("detail") or "")) if name_score(name, re.sub(r"\(.*", "", part)) >= .8), "")
        projects.append({"done": "tamamland" in _low(" ".join(map(str, x.get("labels") or []))), "leader": "yürütücü" in _low(mine), "year": max([int(y) for y in re.findall(r"(?:19|20)\d\d", str(x.get("extra") or ""))], default=0)})
    return {"known": any(sections.values()), "works": works, "citation": cites, "projects": projects, "theses": sum(_theses(result).values()),
            "patent": len(result.get("patents") or []) if result.get("patents_v") else len(sections.get("patents") or []),
            "phd": _phd_year(result), "docent": min([y for y in docent if y], default=0)}


def _count(rule: dict, me: dict) -> tuple[str, int, str, str]:
    """(status, have, label, note) of one rule."""
    metric, need, after, note = rule["metric"], rule["need"], rule.get("after") or "any", ""
    label = INDEXES.get(rule.get("index") or "any", "makale") if metric == "article" else NAMES[metric]
    since = {"phd": me["phd"], "docent": me["docent"]}.get(after, 0)
    undated = after != "any" and not since  # the year of the title is not in the profile
    label += {"phd": ", doktora sonrası", "docent": ", doçentlik sonrası"}.get(after, "")
    if metric in ("article", "conference", "book"):
        rows = [w for w in me["works"] if w["kind"] == metric and w["year"] >= since]
        if rule.get("first_author"):
            label += ", birinci yazar"
            unsure_author = any(w["first"] is None for w in rows)
            rows = [w for w in rows if w["first"]]
        else:
            unsure_author = False
        sure = possible = len(rows)
        index = rule.get("index") or "any"
        if metric == "article" and index != "any":
            test = {"wos": lambda w: w["wos"], "indexed": lambda w: w["indexed"], "trdizin": lambda w: w["trdizin"], "q1": lambda w: w["q"] == "Q1", "q1q2": lambda w: w["q"] in ("Q1", "Q2")}[index]
            sure = sum(test(w) for w in rows)
            possible = sum(test(w) or bool(w["q"]) for w in rows) if index == "wos" else len(rows) if index == "indexed" else sure
            note = f"WoS etiketi olmayan {possible - sure} makale daha SJR listesindeki dergilerde; indeksini kontrol edin." if index == "wos" and possible > sure else ""
        if sure >= need:
            state = "check" if undated else "ok"
        else:
            state = "check" if possible >= need or unsure_author else "miss"
    elif metric == "citation":
        sure = me["citation"]
        state = "miss" if sure < need else "ok" if sure >= 2 * need and not undated else "check"
        note = "Öz atıflar ayrılamıyor." if sure >= need else ""
    else:
        if not me["known"] and metric != "patent":
            return "check", 0, label, "Profilde YÖK bilgisi yok; profili yenileyin."
        if metric == "project":
            rows = [p for p in me["projects"] if p["done"] and (not since or not p["year"] or p["year"] >= since) and (p["leader"] or not rule.get("leader"))]
            sure, label = len(rows), label + (", yürütücü" if rule.get("leader") else "")
        else:
            sure = me["theses"] if metric == "thesis" else me["patent"]
        state = "miss" if sure < need else "check" if after != "any" and (undated or metric != "project") else "ok"
    if undated:
        note = (note + " Unvan yılı profilde yok; tarihe göre ayrılamadı.").strip()
    return state, sure, label, note


async def check(result: dict, uid: str, name: str, title: str, get_llm, refresh: bool = False) -> dict:
    doc = await appointment.criteria(uid, name, get_llm, refresh)
    prof = result.get("profile") or {}
    title = title if title in appointment.TITLES else next_title(prof.get("title") or "")
    out = {"university": name, "title": title, "title_label": appointment.TITLES[title], "url": doc.get("url", ""), "document": doc.get("title", ""), "note": doc.get("note", ""),
           "checked_at": doc.get("checked_at"), "error": doc.get("error", ""), "items": [], "warning": ""}
    items = (doc.get("titles") or {}).get(title) or []
    if not items:
        out["error"] = out["error"] or f"Belgede {out['title_label']} kadrosu için koşul bulunamadı."
        return out
    yok = prof.get("yok") or {}
    place = " / ".join(dict.fromkeys(str(x) for x in (prof.get("faculty"), prof.get("department"), yok.get("area"), yok.get("field")) if x and isinstance(x, str)))
    rules = await _rules(uid, title, items, place, get_llm)
    if rules is None:
        out["warning"] = "Yapay zekâ kapalı ya da yanıt vermedi; koşullar profille karşılaştırılamadı, elle bakın."
        rules = [{"applies": "unsure", "rules": [], "complete": False} for _ in items]
    me = await asyncio.to_thread(_profile, result)
    for item, r in zip(items, rules):
        row = {"text": item["text"], "quote": item["quote"], "status": "check", "parts": [], "note": ""}
        if r["applies"] == "no":
            row["status"] = "skip"
        elif r["rules"]:
            for rule in r["rules"]:
                state, have, label, note = _count(rule, me)
                row["parts"].append({"status": state, "have": have, "need": rule["need"], "label": label, "note": note})
            states = [p["status"] for p in row["parts"]]
            row["status"] = "miss" if "miss" in states else "check" if "check" in states or not r["complete"] else "ok"
            if row["status"] == "miss" and ALTERNATIVE.search(fold(item["text"] + " " + item["quote"])):
                row["status"], row["note"] = "check", "Koşulun başka yolla karşılanma seçeneği var."
            elif row["status"] == "check" and "check" not in states:
                row["note"] = "Sayı tutuyor ama koşulun sayılamayan bir kısmı daha var."
            if r["applies"] == "unsure" and row["status"] != "check":
                row["status"], row["note"] = "check", "Bu koşul bölümünüz için geçerli mi, belgeden bakın."
        else:
            row["note"] = "Profilden hesaplanamaz; elle bakın."
        out["items"].append(row)
    out["counts"] = {k: sum(x["status"] == k for x in out["items"]) for k in ("ok", "miss", "check", "skip")}
    out["place"] = place
    return out
