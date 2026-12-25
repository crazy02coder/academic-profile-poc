"""Rankings in the YÖK University Monitoring and Evaluation General Report.

The report prints only the first twenty universities of an indicator, so a university outside a list has no known
value: that is said as "not in the first 20", never as 0. The tables ship with the app (app/criteria/yok_izleme.json),
under the directory's own university names; nothing here sends a request to YÖK."""
from __future__ import annotations

import json
from functools import lru_cache

from .config import ROOT
from .text import fold

TOP = 20


def _number(text: str) -> float:
    return float(text.replace(".", "").replace(",", "."))


@lru_cache(maxsize=1)
def report() -> dict:
    """The report with a rank on every row; equal values share a rank."""
    from .yokdir import uni_id
    d = json.loads((ROOT / "app/criteria/yok_izleme.json").read_text(encoding="utf-8"))
    for item in d["items"]:
        values = [_number(v) for _, v in item["rows"]]
        ahead = (lambda a, b: a < b) if item.get("world") else (lambda a, b: a > b)
        item["rows"] = [{"id": uni_id(name), "name": name, "value": shown(item, text), "rank": 1 + sum(ahead(v, own) for v in values)}
                        for (name, text), own in zip(item["rows"], values)]
    return d


def shown(item: dict, text: str) -> str:
    if item.get("world"):
        return f"dünyada {text}."
    return f"%{text}" if item["unit"] == "%" else f"{text} {item['unit']}".strip()


def _source(d: dict) -> dict:
    return {k: d[k] for k in ("edition", "published", "url", "page_url")} | {"total": len(d["items"]), "top": TOP}


def university(name: str) -> dict:
    """Indicators in which the university is among the first twenty, in the order of the report."""
    d, want, groups = report(), fold(name), []
    for key, label in d["categories"].items():
        rows = []
        for item in d["items"]:
            own = next((r for r in item["rows"] if fold(r["name"]) == want), None) if item["cat"] == key else None
            if own:
                rows.append({"code": item["code"], "title": item["title"], "page": item["page"], "value": own["value"], "rank": own["rank"], "list": item["rows"]})
        groups.append({"key": key, "label": label, "total": sum(i["cat"] == key for i in d["items"]), "rows": rows})
    found = [r for g in groups for r in g["rows"]]
    return _source(d) | {"count": len(found), "top3": sum(r["rank"] <= 3 for r in found), "top10": sum(r["rank"] <= 10 for r in found), "groups": groups}


def find(query: str) -> list[dict]:
    """Indicators that fit a question best; words are compared by their first letters because of Turkish suffixes."""
    words = [w[:5] for w in fold(query).split() if len(w) > 2]
    scored = []
    for item in report()["items"]:
        if fold(item["code"]) == fold(query):
            return [item]
        title = [t[:5] for t in fold(item["title"]).split()]
        scored.append((sum(w in title for w in words), item))
    best = max((s for s, _ in scored), default=0)
    return [item for s, item in scored if s == best] if best else []


def indicators() -> dict:
    """Titles only, for the comparison page."""
    d = report()
    return _source(d) | {"groups": [{"label": label, "items": [{k: x[k] for k in ("code", "title", "page")} for x in d["items"] if x["cat"] == key]}
                                    for key, label in d["categories"].items()]}


def compare_values(name: str) -> dict:
    d = university(name)
    listed = {r["code"]: r for g in d["groups"] for r in g["rows"]}
    return {"values": {"yok_count": d["count"], "yok_top3": d["top3"], **{code: r["rank"] for code, r in listed.items()}},
            "notes": {x["code"]: listed[x["code"]]["value"] if x["code"] in listed else "İlk 20'de yok" for x in report()["items"]}}
