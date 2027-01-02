"""Marks the parts of a thesis whose wording resembles text written by a language model.

A small linear classifier (app/criteria/ai_trace.json.gz) scores passages of 120-250 words on the processor of this server;
the text is sent nowhere. The result is a hint for a human reader, never a proof: the measured error rates travel with it.
"""
from __future__ import annotations

import asyncio
import gzip
import json
import logging
import math
import re
import time
import uuid
from collections import Counter
from functools import lru_cache

from .config import ROOT
from .text import clean, fold
from .thesis_check import CAPTION, KEEP, ThesisError, outline, read_file

log = logging.getLogger(__name__)
MODEL = ROOT / "app" / "criteria" / "ai_trace.json.gz"
RUNNING = asyncio.Semaphore(1)
JOBS: dict[str, dict] = {}
LEAST, MOST = 120, 250          # words of one passage
_TASKS: set[asyncio.Task] = set()
_TURKISH = re.compile(r"\b(?:ve|bir|bu|ile|için|olarak|olan|daha|göre|da|de|en|çok|gibi|veya)\b", re.I)


# ------------------------------------------------------------------ the classifier
@lru_cache(maxsize=1)
def model() -> dict:
    return json.loads(gzip.decompress(MODEL.read_bytes()))


def normal(text: str) -> str:
    """The same cleaning as in training: wording counts, not digits (a few numbers would hide a text), quote marks or dashes that come from the file format."""
    text = text.replace("İ", "i").replace("I", "ı").lower()
    text = re.sub(r"[’‘`´]", "'", text)
    text = re.sub(r"[“”\"«»]", " ", text)
    text = re.sub(r"\([^)]{0,80}\d{4}[^)]{0,40}\)|\[[\d,;\s–-]+\]", " ", text)
    text = re.sub(r"[–—-]", " ", text)
    text = re.sub(r"\d+([.,]\d+)*", " ", text)
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s.,;:']", " ", text)).strip()


def _words(text: str) -> list[str]:
    tokens = re.findall(r"\b\w+\b|[.,;:]", text)
    return tokens + [f"{a} {b}" for a, b in zip(tokens, tokens[1:])]


def _chars(text: str) -> list[str]:
    out = []
    for word in text.split():
        word = f" {word} "
        for n in range(2, 6):
            out.append(word[:n])
            at = 0
            while at + n < len(word):
                at += 1
                out.append(word[at:at + n])
            if at == 0:  # the word is shorter than n: counted once
                break
    return out


def score(text: str) -> float:
    m, text = model(), normal(text)
    total = m["bias"]
    for part, grams in (("word", _words), ("char", _chars)):
        table = m.get(part)
        if not table:
            continue
        rows = [((1 + math.log(n)) * table[g][0], table[g][1]) for g, n in Counter(grams(text)).items() if g in table]
        size = math.sqrt(sum(v * v for v, _ in rows)) or 1
        total += sum(v * w for v, w in rows) / size
    return total


# ------------------------------------------------------------------ passages
def _lines(page: str, running: set[str]) -> list[str]:
    out = []
    for line in (clean(x) for x in page.splitlines()):
        letters = sum(c.isalpha() for c in line)
        if not line or fold(line) in running or re.fullmatch(r"[\divxlIVXL.\s\-–]+", line) or CAPTION.match(line):
            continue
        if letters < len(line) * .6 or re.match(r"^\d+(?:\.\d+)*\.?\s+\S.{0,90}$", line) and not line.endswith((".", ",", ";")) and len(line.split()) < 11:
            continue  # table rows, formulas and numbered headings
        if len(line.split()) < 9 and sum(c.isupper() for c in line) > letters * .7:
            continue
        out.append(line)
    return out


def passages(doc: dict, tree: dict) -> tuple[list[dict], int]:
    """Running text of the abstract and the chapters, cut at sentence ends. Also returns how many passages were not Turkish."""
    pages = doc["pages"]
    edge = Counter(fold(x) for p in pages for x in {*[clean(y) for y in p.splitlines() if clean(y)][:2], *[clean(y) for y in p.splitlines() if clean(y)][-2:]})
    running = {k for k, n in edge.items() if k and n > max(3, len(pages) * .04)}
    first, end = tree["body"]
    spans = [("Özet", r["page"], r["page"] + 1) for r in tree["rows"] if r["front"] == "ozet" and r["page"] < first][:1]
    chapters = tree["chapters"] or [{"title": "Metin", "page": first + 1, "pages": max(1, end - first)}]
    for i, c in enumerate(chapters):
        stop = chapters[i + 1]["page"] - 1 if i + 1 < len(chapters) else end
        spans.append((c["title"], c["page"] - 1, max(stop, c["page"])))
    out, foreign, used = [], 0, set()
    for title, start, stop in spans:
        sentences: list[tuple[str, int]] = []
        for i in range(start, min(stop, len(pages))):
            if i in used or i in tree["toc"]:
                continue
            used.add(i)
            text = re.sub(r"(\w)-\s+(?=[a-zçğıöşü])", r"\1", " ".join(_lines(pages[i], running)))
            for s in re.split(r"(?<=[.!?…])\s+(?=[A-ZÇĞİÖŞÜ“\"])", text):
                if s:
                    sentences.append((s, i + 1))
        held: list[tuple[str, int]] = []

        def close():
            nonlocal foreign
            text = " ".join(s for s, _ in held)
            words = text.split()
            if len(words) >= LEAST:
                if len(_TURKISH.findall(text)) / len(words) < .035:
                    foreign += 1
                else:
                    out.append({"chapter": title, "page": held[0][1], "words": len(words), "text": text})
            held.clear()
        count = 0
        for sentence, page in sentences:
            size = len(sentence.split())
            if count and count + size > MOST:
                close()
                count = 0
            held.append((sentence, page))
            count += size
            if count >= 200:
                close()
                count = 0
        close()
    return out, foreign


def analyse(name: str, raw: bytes) -> dict:
    doc = read_file(name, raw)
    tree = outline(doc)
    parts, foreign = passages(doc, tree)
    if not parts:
        raise ThesisError("İncelenecek uzunlukta Türkçe paragraf bulunamadı. Yöntem yalnız Türkçe metinde çalışır." if foreign
                          else "İncelenecek uzunlukta paragraf bulunamadı.")
    m = model()
    for p in parts:
        value = score(p["text"])
        p["level"] = "high" if value >= m["high"] else "mid" if value >= m["mid"] else "low"
    total = sum(p["words"] for p in parts)
    share = {k: round(100 * sum(p["words"] for p in parts if p["level"] == k) / total) for k in ("high", "mid")}
    share["low"] = max(0, 100 - share["high"] - share["mid"])
    chapters = []
    for title in dict.fromkeys(p["chapter"] for p in parts):
        rows = [p for p in parts if p["chapter"] == title]
        words = sum(p["words"] for p in rows)
        chapters.append({"title": title, "count": len(rows), "words": words, **{k: round(100 * sum(p["words"] for p in rows if p["level"] == k) / words) for k in ("high", "mid")}})
    return {"name": name, "kind": doc["kind"], "exact_pages": doc["exact_pages"], "pages": len(doc["pages"]), "words": total, "passages": len(parts),
            "foreign": foreign, "share": share, "chapters": chapters, "measured": m["measured"],
            "parts": [{k: p[k] for k in ("chapter", "page", "words", "level")} | ({"text": p["text"]} if p["level"] != "low" else {}) for p in parts]}


# ------------------------------------------------------------------ background jobs
def _prune() -> None:
    now = time.time()
    for key in [k for k, j in JOBS.items() if j["state"] != "running" and now - j["at"] > KEEP]:
        JOBS.pop(key, None)


def start(name: str, raw: bytes) -> dict:
    _prune()
    if sum(j["state"] == "running" for j in JOBS.values()) >= 6:
        raise ThesisError("Şu anda çok sayıda tez inceleniyor; birkaç dakika sonra dene.")
    job = {"id": uuid.uuid4().hex, "state": "running", "stage": "wait", "at": time.time()}
    JOBS[job["id"]] = job
    task = asyncio.create_task(_run(job, name, raw))
    _TASKS.add(task)
    task.add_done_callback(_TASKS.discard)
    return job


async def _run(job: dict, name: str, raw: bytes) -> None:
    try:
        async with RUNNING:
            job["stage"] = "read"
            job["result"] = await asyncio.to_thread(analyse, name, raw)
        job["state"] = "done"
    except ThesisError as exc:
        job.update(state="error", error=str(exc))
    except asyncio.CancelledError:
        raise
    except Exception as exc:  # noqa: BLE001 - the text of the thesis must not reach the log
        log.warning("ai trace failed: %s", type(exc).__name__)
        job.update(state="error", error="İnceleme tamamlanamadı. Belgeyi yeniden yükleyip dene.")
    finally:
        job["at"] = time.time()


def public(job: dict) -> dict:
    return {k: job[k] for k in ("id", "state", "stage", "result", "error") if job.get(k) is not None}


def remove(key: str) -> bool:
    return JOBS.pop(key, None) is not None
