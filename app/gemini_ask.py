"""Asistanların tek yanıt kaynağı: Gemini (kendi Google aramasıyla).

Öğrenci asistanı ve akademisyen asistanı her soruyu doğrudan Gemini'ye sorar; uygulamanın kayıtlı verisi gönderilmez.
Gemini'ye yalnız soru, son konuşma ve konunun kim olduğu (üniversite / akademisyen adı) gider. Yanıt, aramanın
dayandığı kaynaklarla döner. Anahtar Ayarlar > Yapay zekâ'daki Gemini anahtarıdır. Kota dolarsa (429) diğer modeller,
sonra Google araması olmadan denenir (arama aracının kotası modelinkinden ayrıdır ve daha düşüktür).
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
    body = {"contents": turns, "systemInstruction": {"parts": [{"text": SYSTEM}]}}
    models = list(dict.fromkeys(m.removeprefix("models/") for m in (cfg.get("model"), cfg.get("fast_model")) if m)) or ["gemini-2.5-flash"]
    # Kota (429) ya da geçici hata: her model önce aramalı, sonra hemen aramasız (arama kotası ayrıdır); beklemeden sıradaki model.
    attempts = [(m, search) for m in models for search in (True, False)]
    status, seen = 0, set()
    async with httpx.AsyncClient(timeout=90) as client:
        for model, search in attempts:
            response = await client.post(f"{cfg['base_url'].rstrip('/')}/models/{model}:generateContent",
                                         json={**body, **({"tools": [{"google_search": {}}]} if search else {})},
                                         headers={"x-goog-api-key": cfg["key"]})
            status = response.status_code
            seen.add(status)
            if status == 200:
                break
            if status not in (404, 429, 500, 503):  # 404: model bu anahtarda yok, sıradakine geç
                break
    if status != 200:
        raise RuntimeError("Gemini anahtarının kotası doldu (Google AI Studio > plan ve faturalandırma)." if 429 in seen
                           else f"Gemini yanıt vermedi (HTTP {status}).")
    candidate = (response.json().get("candidates") or [{}])[0]
    text = "".join(p.get("text", "") for p in (candidate.get("content") or {}).get("parts") or []).strip()
    if not text:
        raise RuntimeError("Gemini boş yanıt döndürdü.")
    chunks = (candidate.get("groundingMetadata") or {}).get("groundingChunks") or []
    return {"answer": text, "sources": [{"title": clean(c["web"].get("title") or "Kaynak"), "url": c["web"]["uri"]}
                                        for c in chunks if (c.get("web") or {}).get("uri")][:6]}
