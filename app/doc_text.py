"""Belgelerden düz metin: PDF, Excel (xlsx) ve görsel (OCR).

Kurumlar kontenjan, ücret ve koşulları çoğu kez sayfada değil bağlı belgede yayımlar. Hepsi aynı arayüzle okunur:
kind(raw, mime) belgenin türünü, text(raw, kind) metnini verir. OCR için rapidocr-onnxruntime kuruluysa kullanılır;
değilse görsel boş metin döner (uydurma yok).
"""
from __future__ import annotations

import io
import re
import zipfile
from xml.etree import ElementTree

from .text import clean

MAX_PAGES = 12
_NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def kind(raw: bytes, mime: str = "") -> str:
    """"pdf" | "xlsx" | "image" | "html"."""
    mime = (mime or "").lower()
    if raw.startswith(b"%PDF") or "pdf" in mime:
        return "pdf"
    if raw.startswith(b"PK") and ("sheet" in mime or "excel" in mime or b"xl/workbook" in raw[:4000]):
        return "xlsx"
    if mime.startswith("image/") or raw[:8] in (b"\x89PNG\r\n\x1a\n",) or raw[:3] == b"\xff\xd8\xff":
        return "image"
    return "html"


def pdf(raw: bytes) -> str:
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(raw))
    pages = reader.pages[:MAX_PAGES]
    out = "\n".join(clean(p.extract_text() or "") for p in pages)
    if len(out.strip()) < 200:  # taranmış belge: sayfadaki görseller OCR ile okunur
        out = "\n".join(image(pic.data) for p in pages[:6] for pic in p.images)
    return out


def xlsx(raw: bytes) -> str:
    """Her satır bir metin satırı (hücreler " | " ile); paylaşılan metinler ve sayılar okunur."""
    with zipfile.ZipFile(io.BytesIO(raw)) as book:
        shared = []
        if "xl/sharedStrings.xml" in book.namelist():
            root = ElementTree.fromstring(book.read("xl/sharedStrings.xml"))
            shared = ["".join(t.text or "" for t in si.iter(f"{{{_NS['m']}}}t")) for si in root.findall("m:si", _NS)]
        lines = []
        for name in sorted(n for n in book.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", n)):
            for row in ElementTree.fromstring(book.read(name)).iter(f"{{{_NS['m']}}}row"):
                cells = []
                for c in row.findall("m:c", _NS):
                    v = c.find("m:v", _NS)
                    inline = c.find("m:is", _NS)
                    value = (shared[int(v.text)] if c.get("t") == "s" and v is not None and v.text and v.text.isdigit() and int(v.text) < len(shared)
                             else "".join(t.text or "" for t in inline.iter(f"{{{_NS['m']}}}t")) if inline is not None
                             else (v.text or "") if v is not None else "")
                    if clean(value):
                        cells.append(clean(value))
                if cells:
                    lines.append(" | ".join(cells))
    return "\n".join(lines)


_OCR = None


def image(raw: bytes) -> str:
    global _OCR
    try:
        if _OCR is None:
            from rapidocr_onnxruntime import RapidOCR
            _OCR = RapidOCR()
        result, _ = _OCR(raw)
    except Exception:  # noqa: BLE001 — OCR yoksa ya da görsel okunamazsa metin yok
        return ""
    return "\n".join(clean(row[1]) for row in result or [] if len(row) > 1 and clean(row[1]))


def text(raw: bytes, doc: str) -> str:
    try:
        return {"pdf": pdf, "xlsx": xlsx, "image": image}[doc](raw)
    except Exception:  # noqa: BLE001 — bozuk belge boş metin
        return ""
