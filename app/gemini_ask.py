"""Asistanların tek yanıt kaynağı: Gemini (kendi Google aramasıyla).

Öğrenci asistanı ve akademisyen asistanı her soruyu doğrudan Gemini'ye sorar; uygulamanın kayıtlı verisi gönderilmez.
Gemini'ye yalnız soru, son konuşma ve konunun kim olduğu (üniversite / akademisyen adı) gider. Yanıt, aramanın
dayandığı kaynaklarla döner. Anahtar Ayarlar > Yapay zekâ'daki Gemini anahtarıdır.
"""
from __future__ import annotations

import httpx

from . import ai_settings
from .text import clean

SYSTEM = ("Türkçe, kısa ve net yanıt ver. Güncel olgular (ücret, tarih, puan, şart, kontenjan, yayın) için Google aramasını kullan; "
          "önceliği resmî kaynaklara ver ve hangi yıla ait olduğunu belirt. Bilmediğini uydurma.")


async def ask(question: str, subject: str, history: list[dict] | None = None) -> dict:
    """{"answer", "sources": [{"title", "url"}]}; anahtar yoksa ya da Gemini yanıt vermezse RuntimeError."""
    cfg = ai_settings.resolved("gemini")
    if not cfg.get("key"):
        raise RuntimeError("Gemini anahtarı tanımlı değil (Ayarlar > Yapay zekâ).")
    turns = [{"role": "model" if h.get("role") == "assistant" else "user", "parts": [{"text": str(h["content"])[:2000]}]}
             for h in (history or [])[-6:] if h.get("role") in ("user", "assistant") and h.get("content")]
    turns.append({"role": "user", "parts": [{"text": f"Konu: {subject}\nSoru: {question}"}]})
    body = {"contents": turns, "systemInstruction": {"parts": [{"text": SYSTEM}]}, "tools": [{"google_search": {}}]}
    model = (cfg.get("model") or "gemini-2.5-flash").removeprefix("models/")
    async with httpx.AsyncClient(timeout=90) as client:
        response = await client.post(f"{cfg['base_url'].rstrip('/')}/models/{model}:generateContent", json=body,
                                     headers={"x-goog-api-key": cfg["key"]})
    if response.status_code != 200:
        raise RuntimeError(f"Gemini yanıt vermedi (HTTP {response.status_code}).")
    candidate = (response.json().get("candidates") or [{}])[0]
    text = "".join(p.get("text", "") for p in (candidate.get("content") or {}).get("parts") or []).strip()
    if not text:
        raise RuntimeError("Gemini boş yanıt döndürdü.")
    chunks = (candidate.get("groundingMetadata") or {}).get("groundingChunks") or []
    return {"answer": text, "sources": [{"title": clean(c["web"].get("title") or "Kaynak"), "url": c["web"]["uri"]}
                                        for c in chunks if (c.get("web") or {}).get("uri")][:6]}
