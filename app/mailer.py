"""Kullanıcının kendi Gmail hesabından e-posta (SMTP + Google "uygulama şifresi").

Ayarlar proje kökünde, yalnız sahibinin okuyabildiği `.mail-settings.json` dosyasında durur (git'e girmez). Şifre
yalnız Ayarlar sayfasından girilir ve arayüze hiçbir zaman geri gönderilmez. Uygulama kendiliğinden mail atmaz:
her gönderim kullanıcının "Gönder" düğmesine basmasıyla olur. Toplu gönderim yoktur (tek alıcı, günlük sınır).
"""
from __future__ import annotations

import html
import json
import os
import re
import smtplib
import ssl
import threading
import time
from email.message import EmailMessage
from email.utils import formataddr, make_msgid

from .config import ROOT

PATH = ROOT / ".mail-settings.json"
HOST, PORT = "smtp.gmail.com", 465
DAILY_LIMIT = 50  # kişisel kullanım; Gmail'in kendi sınırı (~500) çok altında: hesap spam diye kapanmasın
EMAIL = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
_LOCK = threading.Lock()
_SENT: list[float] = []


def _load() -> dict:
    try:
        data = json.loads(PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _write(data: dict) -> None:
    tmp = PATH.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    tmp.replace(PATH)


def public() -> dict:
    d = _load()
    return {"configured": bool(d.get("user") and d.get("password")), "user": d.get("user") or "",
            "name": d.get("name") or "", "daily_limit": DAILY_LIMIT}


def save(user: str, password: str = "", name: str = "", clear: bool = False) -> dict:
    if clear:
        PATH.unlink(missing_ok=True)
        return public()
    d = _load()
    user = (user or "").strip()
    if not EMAIL.match(user):
        raise ValueError("Geçerli bir Gmail adresi yazın.")
    d["user"], d["name"] = user, (name or "").strip()[:80]
    password = re.sub(r"\s+", "", password or "")  # Google şifreyi 4'lü gruplar halinde gösterir
    if password:
        if len(password) != 16:
            raise ValueError("Uygulama şifresi 16 karakterdir (Google hesabı → Güvenlik → Uygulama şifreleri).")
        d["password"] = password
    if not d.get("password"):
        raise ValueError("Uygulama şifresini yazın.")
    _write(d)
    return public()


def paragraphs(text: str) -> list[str]:
    return [p.strip() for p in re.split(r"\n\s*\n|(?<=[.!?])\s{2,}", text or "") if p.strip()]


def render(body: str, *, title: str = "", ref_title: str = "", ref_meta: str = "", sender: str = "") -> str:
    """Sade, her istemcide düzgün görünen HTML şablonu (tablo düzeni, satır içi stil)."""
    paras = "".join(f'<p style="margin:0 0 14px;line-height:1.65">{html.escape(p).replace(chr(10), "<br>")}</p>'
                    for p in paragraphs(body))
    ref = ""
    if ref_title:
        ref = (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px">'
               f'<tr><td style="border-left:3px solid #0f766e;background:#f0fdfa;padding:12px 16px;border-radius:6px">'
               f'<div style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#0f766e;font-weight:700">İlgili çalışma</div>'
               f'<div style="font-size:15px;font-weight:600;color:#0f172a;margin-top:4px">{html.escape(ref_title)}</div>'
               + (f'<div style="font-size:12.5px;color:#64748b;margin-top:2px">{html.escape(ref_meta)}</div>' if ref_meta else "")
               + "</td></tr></table>")
    heading = f'<h1 style="margin:0 0 18px;font-size:19px;color:#0f172a">{html.escape(title)}</h1>' if title else ""
    return f"""<!doctype html><html lang="tr"><body style="margin:0;background:#f4f6f8;padding:24px 12px;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1e293b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0">
<tr><td style="height:4px;background:#0f766e;border-radius:12px 12px 0 0"></td></tr>
<tr><td style="padding:28px 32px 8px;font-size:15px">{heading}{ref}{paras}</td></tr>
<tr><td style="padding:0 32px 24px;font-size:14px;color:#334155">{html.escape(sender)}</td></tr>
</table>
<div style="font-size:11px;color:#94a3b8;margin-top:12px">Bu e-posta gönderen kişinin kendi hesabından gönderildi.</div>
</td></tr></table></body></html>"""


def send(to: str, subject: str, body: str, *, cc_self: bool = False, ref_title: str = "", ref_meta: str = "") -> dict:
    d = _load()
    if not (d.get("user") and d.get("password")):
        raise RuntimeError("Gmail ayarı yok: Ayarlar → E-posta bölümünden adresinizi ve uygulama şifresini girin.")
    to = (to or "").strip()
    if not EMAIL.match(to):
        raise ValueError("Alıcı adresi geçersiz.")
    subject = re.sub(r"[\r\n]+", " ", subject or "").strip()[:200]
    if not subject or not (body or "").strip():
        raise ValueError("Konu ve mesaj boş olamaz.")
    with _LOCK:
        now = time.time()
        _SENT[:] = [t for t in _SENT if now - t < 86400]
        if len(_SENT) >= DAILY_LIMIT:
            raise RuntimeError(f"Günlük gönderim sınırına ulaşıldı ({DAILY_LIMIT}).")
        if _SENT and now - _SENT[-1] < 5:
            raise RuntimeError("Çok hızlı: birkaç saniye bekleyip tekrar deneyin.")
        _SENT.append(now)
    msg = EmailMessage()
    msg["From"] = formataddr((d.get("name") or "", d["user"]))
    msg["To"] = to
    if cc_self:
        msg["Cc"] = d["user"]
    msg["Reply-To"] = d["user"]
    msg["Subject"] = subject
    msg["Message-ID"] = make_msgid(domain=d["user"].split("@")[-1])
    msg.set_content(body.strip())
    msg.add_alternative(render(body, ref_title=ref_title, ref_meta=ref_meta), subtype="html")
    try:
        with smtplib.SMTP_SSL(HOST, PORT, context=ssl.create_default_context(), timeout=30) as smtp:
            smtp.login(d["user"], d["password"])
            smtp.send_message(msg)
    except smtplib.SMTPAuthenticationError:
        with _LOCK:
            _SENT.pop()
        raise RuntimeError("Gmail girişi reddedildi: adres ya da uygulama şifresi yanlış (normal Gmail şifresi çalışmaz).") from None
    except (smtplib.SMTPException, OSError) as exc:
        with _LOCK:
            _SENT.pop()
        raise RuntimeError(f"Mail gönderilemedi ({type(exc).__name__}).") from None
    return {"ok": True, "to": to, "cc": d["user"] if cc_self else ""}


def test() -> dict:
    d = _load()
    return send(d.get("user") or "", "Akademik İz — e-posta denemesi",
                "Merhaba,\n\nBu bir deneme mesajıdır. Gmail bağlantınız çalışıyor; tez önerisi gibi yerlerden mail gönderebilirsiniz.",
                ref_title="Bağlantı denemesi", ref_meta=time.strftime("%d.%m.%Y %H:%M"))
