"""Üniversite sohbeti: soru Gemini'ye (Google aramasıyla) gider; kayıtlı veri gönderilmez (bkz. gemini_ask)."""
from __future__ import annotations


def unavailable(message: str = "Yapay zekâ bağlantısı şu anda kullanılamıyor. Yanıt oluşturulamadı; biraz sonra yeniden deneyebilirsiniz.") -> dict:
    return {"answer": message, "sources": [], "status": "unavailable"}


async def answer(uid: str, university: dict, llm, *, question: str, messages: list[dict],
                 section: str | None = None, faculty: str = "", department: str = "") -> dict:
    """Her soru doğrudan Gemini'ye (Google aramasıyla) gider; kayıtlı veri gönderilmez (bkz. gemini_ask)."""
    from . import gemini_ask
    try:
        got = await gemini_ask.ask(question, f"{university['name']} (Türkiye'de üniversite)", messages)
    except RuntimeError as exc:
        return unavailable(str(exc))
    except Exception:  # noqa: BLE001
        return unavailable("Gemini'ye şu anda ulaşılamıyor. Biraz sonra yeniden deneyebilirsin.")
    return {"answer": got["answer"], "status": "answered", "general": True,
            "sources": [{"id": f"G{i + 1}", "title": x["title"], "url": x["url"]} for i, x in enumerate(got["sources"])]}
