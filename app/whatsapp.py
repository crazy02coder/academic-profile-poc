"""WhatsApp'a bağlı cihaz olarak bağlanma (QR) ve kullanıcının kendi numarasına ("Kendine mesaj") gönderme.

crazy02coder/Mcp projesindeki whatsapp-web.js yaklaşımının Python karşılığı: neonize (whatsmeow) tarayıcı açmadan
WhatsApp Web protokolüyle bağlanır. Telefonda WhatsApp → Bağlı cihazlar → Cihaz bağla ile QR okutulur; oturum
yerel diskte (.whatsapp.db) saklanır, uygulama yeniden açıldığında QR gerekmez. Mesaj yalnız bağlı hesabın kendi
numarasına gönderilir; başka numaraya gönderme yoktur.
"""
from __future__ import annotations

import asyncio
import logging
import time

from .ai_settings import ROOT

log = logging.getLogger(__name__)
DB = ROOT / ".whatsapp.db"

# state: off (bağlı değil) | connecting | qr (okutulmayı bekliyor) | ready | error
_state: dict = {"state": "off", "qr": "", "qr_at": 0.0, "phone": "", "lid": "", "error": ""}
_client = None
_lock = asyncio.Lock()


_WHY = {"text": ""}
# Kendi sohbetine ("Kendine mesaj") yazılan komutlara cevap veren işlev: async (metin) -> None (main.py bağlar).
# Yalnız bağlı hesabın kendi sohbeti dinlenir; başka kişilerden ya da gruplardan gelen mesajlar okunmaz.
HANDLER = None
BOT_MARK = "🎓 "          # botun cevapları bununla başlar; kendi cevabına cevap verilmez
_SENT: list[str] = []      # botun gönderdiği mesaj kimlikleri (döngü önleme)
_STARTED = {"at": 0.0}


def available() -> bool:
    try:
        import neonize  # noqa: F401
        _WHY["text"] = ""
        return True
    except Exception as exc:  # noqa: BLE001 — paket ya da yerel kütüphane yok
        # Neden yüklenemediği arayüze gider (ör. paket kurulu ama libmagic sistem kütüphanesi eksik).
        _WHY["text"] = "paket kurulu değil" if isinstance(exc, ModuleNotFoundError) and "neonize" in str(exc) else str(exc)[:160]
        return False


def paired() -> bool:
    """Daha önce QR okutulmuş bir oturum diskte var mı (açılışta kendiliğinden bağlanmak için)."""
    return DB.exists() and DB.stat().st_size > 0


def status() -> dict:
    out = {k: _state[k] for k in ("state", "error")}
    phone = _state["phone"]
    out["phone"] = f"+{phone[:2]} {phone[2:5]} ••• {phone[-2:]}" if len(phone) > 7 else phone
    # QR kodu ~20 sn'de bir yenilenir; eskiyen kod gösterilmez
    out["qr"] = _state["qr"] if _state["state"] == "qr" and time.time() - _state["qr_at"] < 60 else ""
    out["available"] = available()
    out["why"] = _WHY["text"]
    out["paired"] = paired()
    return out


def ready() -> bool:
    return _state["state"] == "ready" and _client is not None


def _set(**kw) -> None:
    _state.update(kw)


async def connect() -> dict:
    """Bağlanır; oturum yoksa QR üretir (status()["qr"] → SVG data URI)."""
    global _client
    async with _lock:
        if _client is not None and _state["state"] in ("connecting", "qr", "ready"):
            return status()
        if not available():
            _set(state="error", error="WhatsApp bileşeni (neonize) kurulu değil.")
            return status()
        import segno
        from neonize.aioze.client import NewAClient
        from neonize.events import ConnectedEv, DisconnectedEv, LoggedOutEv, MessageEv, PairStatusEv, TemporaryBanEv
        from neonize.proto.waCompanionReg.WAWebProtobufsCompanionReg_pb2 import DeviceProps

        client = NewAClient(str(DB), props=DeviceProps(os="Akademik İz", platformType=DeviceProps.DESKTOP))

        async def on_qr(_c, data: bytes):
            _set(state="qr", qr=segno.make_qr(data).svg_data_uri(scale=6, border=2), qr_at=time.time(), error="")

        async def on_connected(c, _ev):
            phone = ""
            try:
                me = await c.get_me()
                phone = me.JID.User
            except Exception:  # noqa: BLE001
                log.exception("WhatsApp: kendi numara okunamadı")
            lid = ""
            try:
                lid = me.LID.User  # yeni WhatsApp sürümlerinde kendi sohbet LID ile gelir
            except Exception:  # noqa: BLE001
                pass
            _STARTED["at"] = _STARTED["at"] or time.time()
            _set(state="ready", qr="", phone=phone, lid=lid, error="")
            log.info("WhatsApp bağlandı")

        async def on_pair(_c, ev):
            if getattr(ev, "Error", ""):
                _set(state="error", error=f"Eşleştirme başarısız: {ev.Error}")

        async def on_logged_out(_c, _ev):
            # Telefondan "cihazın bağlantısını kes" yapıldı: oturum geçersiz, yeniden QR gerekir.
            await _drop(forget=True)
            _set(state="off", error="WhatsApp oturumu telefondan kapatıldı; yeniden bağlayın.")

        async def on_disconnected(_c, _ev):
            if _state["state"] == "ready":
                _set(state="connecting")  # whatsmeow kendiliğinden yeniden bağlanır

        async def on_ban(_c, ev):
            _set(state="error", error=f"WhatsApp geçici olarak engelledi ({getattr(ev, 'Code', '')}).")

        async def on_message(_c, ev):
            try:
                info, src = ev.Info, ev.Info.MessageSource
                me = {x for x in (_state.get("phone"), _state.get("lid")) if x}
                if not src.IsFromMe or src.IsGroup or src.Chat.User not in me or info.ID in _SENT:
                    return
                ts = info.Timestamp / 1000 if info.Timestamp > 1e11 else info.Timestamp
                if ts and ts < _STARTED["at"] - 30:  # bağlanırken gelen eski mesajlar cevaplanmaz
                    return
                m = ev.Message
                text = (m.conversation or m.extendedTextMessage.text or "").strip()
                if not text or text.startswith(BOT_MARK.strip()) or HANDLER is None:
                    return
                asyncio.create_task(HANDLER(text))
            except Exception:  # noqa: BLE001 — tek mesajın hatası bağlantıyı düşürmez
                log.exception("WhatsApp: mesaj işlenemedi")

        client.event(MessageEv)(on_message)
        client.qr(on_qr)
        client.event(ConnectedEv)(on_connected)
        client.event(PairStatusEv)(on_pair)
        client.event(LoggedOutEv)(on_logged_out)
        client.event(DisconnectedEv)(on_disconnected)
        client.event(TemporaryBanEv)(on_ban)
        _client = client
        _set(state="connecting", error="", qr="")
        try:
            task = await client.connect()
        except Exception as exc:  # noqa: BLE001
            _client = None
            _set(state="error", error=f"Bağlanılamadı ({type(exc).__name__}).")
            return status()

        def done(t: asyncio.Task):
            if t.cancelled():
                return
            exc = t.exception()
            if exc and _client is client:
                _set(state="error", error=f"Bağlantı kapandı ({type(exc).__name__}: {str(exc)[:120]}).")
        task.add_done_callback(done)
        return status()


async def send(target: str, text: str) -> None:
    """target: "self" (kendi numara, "Kendine mesaj"), "+905…" (kişi) ya da "…@g.us" (bağlı hesabın üye olduğu grup)."""
    if not ready():
        raise RuntimeError("WhatsApp bağlı değil (Ayarlar → Bildirimler → WhatsApp'ı bağla).")
    from neonize.utils.jid import build_jid
    if target == "self":
        phone = _state["phone"]
        if not phone:
            me = await _client.get_me()
            phone = me.JID.User
            _set(phone=phone)
        jid = build_jid(phone)
    elif target.endswith("@g.us"):
        jid = build_jid(target.split("@", 1)[0], "g.us")
    else:
        digits = "".join(ch for ch in target if ch.isdigit())
        if len(digits) < 10:
            raise RuntimeError("Numara geçersiz.")
        jid = build_jid(digits)
    resp = await asyncio.wait_for(_client.send_message(jid, text), 30)
    if text.startswith(BOT_MARK):
        _SENT.append(getattr(resp, "ID", ""))
        del _SENT[:-200]


async def reply(text: str) -> None:
    """Botun kendi sohbete cevabı (uzun metin WhatsApp sınırına göre parçalanır)."""
    text = text.strip()
    while text:
        part, text = text[:3500], text[3500:]
        if text and "\n" in part:
            cut = part.rfind("\n")
            part, text = part[:cut], part[cut + 1:] + text
        await send("self", BOT_MARK + part)


async def groups() -> list[dict]:
    """Bağlı hesabın üye olduğu gruplar (alıcı seçimi için)."""
    if not ready():
        raise RuntimeError("WhatsApp bağlı değil.")
    from neonize.utils.jid import Jid2String
    rows = await asyncio.wait_for(_client.get_joined_groups(), 20)
    try:
        names = {c.JID.User: c.Info.FullName or c.Info.PushName for c in await asyncio.wait_for(_client.contact.get_all_contacts(), 20)}
    except Exception:  # noqa: BLE001 — rehber okunamazsa üyeler numarayla görünür
        names = {}

    def people(g) -> list[dict]:
        found = []
        for p in g.Participants:
            j = p.PhoneNumber if p.PhoneNumber.User else p.JID
            if j.Server == "s.whatsapp.net":
                found.append({"phone": "+" + j.User, "name": names.get(j.User) or "+" + j.User})
        return sorted(found, key=lambda x: x["name"].lower())

    out = [{"jid": Jid2String(g.JID), "name": g.GroupName.Name or "Adsız grup", "members": len(g.Participants), "people": people(g)} for g in rows]
    return sorted(out, key=lambda g: g["name"].lower())


async def contacts() -> list[dict]:
    """Bağlı hesabın rehberi (alıcı seçimi için): ad ve numara."""
    if not ready():
        raise RuntimeError("WhatsApp bağlı değil.")
    rows = await asyncio.wait_for(_client.contact.get_all_contacts(), 20)
    out = {}
    for c in rows:
        name = c.Info.FullName or c.Info.FirstName  # yalnız rehbere kayıtlı kişiler (tanınmayan numaralar gelmez)
        if name and c.JID.Server == "s.whatsapp.net":
            out[c.JID.User] = {"phone": "+" + c.JID.User, "name": name}
    return sorted(out.values(), key=lambda c: c["name"].lower())


async def avatar(phone: str) -> str:
    """Kişinin profil fotoğrafının adresi; yoksa ya da gizliyse boş."""
    from neonize.utils.jid import build_jid
    digits = "".join(ch for ch in phone if ch.isdigit())
    if not ready() or not digits:
        return ""
    try:
        return (await asyncio.wait_for(_client.get_profile_picture(build_jid(digits)), 10)).URL
    except Exception:  # noqa: BLE001 — fotoğraf yok ya da gizli
        return ""


async def _drop(forget: bool = False) -> None:
    global _client
    client, _client = _client, None
    if client is not None:
        for step in ("disconnect", "stop"):
            try:
                await asyncio.wait_for(getattr(client, step)(), 5)
            except Exception:  # noqa: BLE001
                pass
    if forget:
        for path in (DB, DB.with_name(DB.name + "-wal"), DB.with_name(DB.name + "-shm")):
            try:
                path.unlink(missing_ok=True)
            except OSError:
                log.warning("WhatsApp oturum dosyası silinemedi: %s", path)


async def logout() -> dict:
    """Bağlı cihazı WhatsApp'tan çıkarır ve yerel oturumu siler."""
    if _client is not None and _state["state"] == "ready":
        try:
            await asyncio.wait_for(_client.logout(), 10)
        except Exception:  # noqa: BLE001
            log.warning("WhatsApp çıkışı sunucuya iletilemedi; yerel oturum yine de silinir")
    await _drop(forget=True)
    _set(state="off", qr="", phone="", error="")
    return status()


async def shutdown() -> None:
    await _drop(forget=False)
