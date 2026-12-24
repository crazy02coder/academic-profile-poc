"""WhatsApp botu: kullanıcı kendi sohbetine ("Kendine mesaj") yazar, Akademik İz cevap verir.

    Serdar Müldür yayınlar   → son yayınlar (kayıtlı profil varsa anında, yoksa YÖK'ten bulunur ve çıkarılır)
    Serdar Müldür            → kısa profil
    2                        → aynı adlı kişilerden 2. seçilir
    tezleri neler?           → son açılan kişi hakkında soru (profil asistanı cevaplar)
    yardım                   → komutlar

Yalnız bağlı hesabın kendi sohbeti dinlenir (whatsapp.on_message). Profil çıkarma uygulamanın normal akışıyla yapılır
(kayıt → git → kaynak); sonuç uygulamada da görünür.
"""
from __future__ import annotations

import asyncio
import logging
import re
import time

from . import whatsapp
from .text import fold, name_score

log = logging.getLogger(__name__)
# Kişi adından sonra gelen istek sözcüğü
# Tüm cevaplar kayıtlı profilden gelir (yapay zekâya gönderilmez). Sözcük → bölüm.
# Uygulamadaki profil sekmeleriyle aynı: Yayınlar, Akademik geçmiş, Dersler, Tezler, Projeler, İş birlikleri,
# Patentler, Ekstra bilgi (+ tek tek: ödüller, üyelikler, görevler, deneyim, eğitim). Önce çok sözcüklü ifadeler.
_PHRASES = {"akademik gecmis": "career", "akademik kariyer": "career", "is birlikleri": "collab", "is birligi": "collab",
            "ekstra bilgi": "extra", "ek bilgi": "extra", "is deneyimi": "experience", "is gecmisi": "experience",
            "verdigi dersler": "courses", "yonettigi tezler": "theses", "arastirma projeleri": "projects",
            "idari gorevler": "admin", "ilgi alanlari": "extra", "calisma alanlari": "extra", "sanatsal faaliyetler": "art"}
_WORDS = {"pubs": "yayin yayinlar yayinlari makale makaleler makaleleri bildiri bildiriler kitap kitaplar eser eserler",
          "profile": "profil profili ozet bilgi bilgiler kim hakkinda",
          "career": "kariyer gecmis gecmisi unvan unvanlar akademik",
          "courses": "ders dersler dersleri",
          "theses": "tez tezler tezleri danismanlik",
          "projects": "proje projeler projeleri tubitak bap",
          "collab": "isbirligi isbirlikleri ortak ortaklar firma firmalar sanayi",
          "patents": "patent patentler patentleri bulus buluslar",
          "extra": "ekstra ilgi alan alanlar",
          "awards": "odul oduller odulleri tesvik",
          "memberships": "uyelik uyelikler uyelikleri dernek",
          "admin": "gorev gorevler gorevleri idari",
          "service": "editorluk editorlukler editorlukleri editor hakemlik hakemlikler hakemlikleri hakem",
          "experience": "deneyim deneyimler deneyimi tecrube",
          "art": "sanat sanatsal",
          "education": "egitim ogrenim mezuniyet okul",
          "score": "puan puani docentlik"}
ASKS = {w: kind for kind, words in _WORDS.items() for w in words.split()}
LABELS = {"career": "Akademik geçmiş", "courses": "Dersler", "theses": "Yönettiği tezler", "projects": "Projeler",
          "collab": "İş birlikleri", "patents": "Patentler", "extra": "Ekstra bilgi", "awards": "Ödüller",
          "memberships": "Üyelikler", "admin": "İdari görevler", "service": "Editörlük ve hakemlik", "experience": "Deneyim", "art": "Sanatsal faaliyetler",
          "education": "Eğitim"}
TABS = "yayınlar, akademik geçmiş, dersler, tezler, projeler, iş birlikleri, patentler, ekstra bilgi"
HELP = ("Her mesaja @akademikIz ile başla.\n\n"
        "Örnekler:\n"
        "• @akademikIz Serdar Müldür - yayınlar, dersler, projeler\n"
        "• @akademikIz Gülsüm Kayabaşı Koru - akademik geçmiş, tezler\n"
        "• @akademikIz Serdar Müldür → kısa profil\n"
        "• @akademikIz 2 → aynı adlı kişilerden 2.'yi seç\n"
        "• @akademikIz patentler → son açılan kişinin patentleri\n\n"
        f"İstenebilenler (profildeki sekmeler): {TABS}.\n"
        "Tek tek de olur: ödüller, üyelikler, görevler, deneyim, eğitim.")
STATE: dict = {"choices": [], "ask": "", "jid": "", "name": "", "messages": [], "at": 0.0}
_BUSY = asyncio.Lock()


# Bot yalnız "@akademikIz" ile başlayan mesajlara cevap verir (küçük-büyük harf ve "akademek" yazımı da olur).
TRIGGER = re.compile(r"^\s*@\s*akadem[ie]k\s*[iİı]z\b[\s:,.-]*", re.I)


async def handle(text: str) -> None:
    """Kendi sohbetten gelen mesaj; "@akademikIz" ile başlamıyorsa yok sayılır. Hatalar cevap olarak yazılır."""
    m = TRIGGER.match(text or "")
    if not m:
        return
    text = text[m.end():].strip() or "yardım"
    try:
        async with _BUSY:  # mesajlar sırayla cevaplanır
            await _handle(text.strip())
    except Exception as exc:  # noqa: BLE001
        log.exception("WhatsApp botu")
        await _say(f"Bir hata oldu: {type(exc).__name__}. Biraz sonra yeniden dene.")


async def _say(text: str) -> None:
    try:
        await whatsapp.reply(text)
    except Exception:  # noqa: BLE001
        log.exception("WhatsApp botu: cevap gönderilemedi")


def _split(text: str) -> tuple[str, str]:
    """"Serdar Müldür yayınlar" → ("Serdar Müldür", "pubs"); istek sözcüğü yoksa ("…", "")."""
    words = text.split()
    if words and (ask := ASKS.get(fold(words[-1]).strip("?.!,"))):
        return " ".join(words[:-1]), ask
    return text, ""


QWORDS = {"ne", "neler", "nedir", "hangi", "hangisi", "kac", "nerede", "nereden", "mi", "mu", "var", "yok", "nasil", "neden",
          "kim", "kimle", "kimlerle", "tez", "tezleri", "tezler", "proje", "projeler", "projeleri", "ders", "dersleri", "son",
          "en", "ile", "ve", "hakkinda", "anlat", "ozetle", "listele", "goster", "what", "which", "how"}


def _looks_like_name(text: str) -> bool:
    words = text.split()
    return 2 <= len(words) <= 5 and not text.endswith("?") and not any(fold(w).strip(",.") in QWORDS for w in words) and all(re.fullmatch(r"[^\W\d_][\w.'’-]*", w) for w in words)


async def _handle(text: str) -> None:
    low = fold(text)
    if low in {"yardim", "help", "komutlar", "?"}:
        await _say(HELP)
        return
    # Seçim: "2"
    if re.fullmatch(r"\d{1,2}", text) and STATE["choices"]:
        i = int(text) - 1
        if not 0 <= i < len(STATE["choices"]):
            await _say(f"1 ile {len(STATE['choices'])} arasında bir numara yaz.")
            return
        person, ask = STATE["choices"][i], STATE["ask"]
        STATE["choices"] = []
        await _open(person, ask)
        return
    # "Ad Soyad - dersler, yayınlar, projeler": tireden önce ad, sonra virgülle ayrılmış istekler
    if m := re.match(r"^(.+?)\s+[-–—]\s*(.*)$|^(.+?)\s*[–—]\s*(.*)$", text):
        name = (m.group(1) or m.group(3)).strip()
        asks = [x.strip() for x in re.split(r"[,;\n]+", m.group(2) if m.group(1) else m.group(4)) if x.strip()] or ["profil"]
        if not await _from_saved(name, asks) and not await _find(name, asks):
            await _say(f"YÖK'te \"{name}\" adlı akademisyen bulunamadı. Ad ve soyadı tam yaz.")
        return
    name, ask = _split(text)
    if ask or _looks_like_name(name):
        asks = [ask or "profil"]
        if await _from_saved(name, asks):
            return
        if await _find(name, asks):
            return
        if ask:
            await _say(f"\"{name}\" bulunamadı. Ad ve soyadı tam yaz.")
            return
    if STATE["jid"] and time.time() - STATE["at"] < 6 * 3600:
        await _question(text)
        return
    await _say("Kimi aradığını anlamadım. Örnek: \"Serdar Müldür yayınlar\". Komutlar için: yardım")


# ------------------------------------------------------------------ kişi bulma
def _kind(ask: str) -> str:
    """"akademik geçmiş" → career: önce çok sözcüklü ifade, sonra sondan başlayarak tanınan ilk sözcük."""
    t = " ".join(re.findall(r"[a-z]+", fold(ask)))
    for phrase, kind in _PHRASES.items():
        if phrase in t:
            return kind
    for w in reversed(t.split()):
        if w in ASKS:
            return ASKS[w]
    return ""


def _only_pubs(asks: list[str]) -> bool:
    return all(_kind(a) == "pubs" for a in asks)


async def _from_saved(name: str, asks: list[str]) -> bool:
    """Bu bilgisayarda çıkarılmış profiller arasında adı tutan tek kişi varsa doğrudan o."""
    from . import history as history_store
    from .main import _result_for
    chats = await asyncio.to_thread(history_store.list_all)
    hits = [c for c in chats if c.get("name") and name_score(name, c["name"]) >= 0.92]
    if len({fold(c["name"]) for c in hits}) != 1:
        return False
    result = await asyncio.to_thread(_result_for, hits[0]["job_id"])
    if not result or (result.get("light") and not _only_pubs(asks)):
        return False
    await _respond(result, asks)
    return True


_KNOWN: dict = {"at": 0.0, "people": []}


def _known_people() -> list[dict]:
    """Bu bilgisayarda kayıtlı kadro listelerindeki kişiler (fakülte/bölüm kadroları, önceki aramalar): ad ve YÖK
    bağlantısı. Kişi önce burada aranır; bulunursa YÖK'e arama isteği atılmaz. 10 dakikada bir yeniden okunur."""
    import json
    from . import yokdir
    if time.time() - _KNOWN["at"] < 600:
        return _KNOWN["people"]
    seen, out = set(), []
    folder = yokdir._cache("x").parent
    for prefix in ("people2-", "depstaff-", "search2-", "unistaff-"):
        for path in folder.glob(prefix + "*.json"):
            try:
                rows = json.loads(path.read_text(encoding="utf-8")).get("data") or []
            except (OSError, ValueError):
                continue
            for p in rows if isinstance(rows, list) else []:
                if isinstance(p, dict) and p.get("name") and p.get("url") and p.get("yok_id") not in seen:
                    seen.add(p.get("yok_id"))
                    out.append(yokdir.public_person(p))
    _KNOWN.update(at=time.time(), people=out)
    return out


async def _find(name: str, ask: list[str]) -> bool:
    """Kişiyi bulur: önce yerel kadro kayıtları (ağsız), yoksa YÖK'te ad araması. Tek kişi → açılır (profil yerel →
    git → kaynak), birden çok → numaralı liste, yok → bilgi."""
    from . import yokdir
    close = [p for p in await asyncio.to_thread(_known_people) if name_score(name, p["name"]) >= 0.92]
    if not close:
        try:
            people = await yokdir.search_people(name, limit=20)
        except Exception as exc:  # noqa: BLE001 — YÖK yanıt vermezse kullanıcıya söylenir
            await _say(f"YÖK'te arama yapılamadı ({type(exc).__name__}). Biraz sonra yeniden dene.")
            return True
        close = [p for p in people if name_score(name, p["name"]) >= 0.85]
    if not close:
        if len(name.split()) >= 2 and _looks_like_name(name):
            await _say(f"YÖK'te \"{name}\" adlı akademisyen bulunamadı.")
            return True
        return False
    if len(close) == 1:
        await _open(close[0], ask)
        return True
    STATE.update(choices=close[:9], ask=ask)
    lines = [f"{i}) {p.get('title', '')} {p['name']} — {p.get('university', '')}{' / ' + p['department'] if p.get('department') else ''}"
             for i, p in enumerate(close[:9], 1)]
    await _say(f"{len(close)} kişi bulundu, hangisi? Numarasını yaz:\n" + "\n".join(lines))
    return True


async def _open(person: dict, ask: list[str]) -> None:
    """Seçilen kişi: kayıtlı profil varsa hemen, yoksa uygulamanın profil çıkarma akışı başlar ve bitince yazılır.
    Yalnız yayın istendiyse hafif tarama (yalnız yayın kaynakları) yapılır; daha hızlıdır."""
    from .main import JobIn, _saved_profile, _start
    data = JobIn(name=person["name"], yok_url=person.get("url") or "", university=person.get("university") or "",
                 department=person.get("department_raw") or person.get("department") or "", orcid=person.get("orcid") or "",
                 light=_only_pubs(ask))
    if not data.yok_url:
        await _say("Bu kişinin YÖK bağlantısı yok; uygulamadan aç.")
        return
    if saved := await asyncio.to_thread(_saved_profile, data):
        await _respond(saved, ask)
        return
    jid = _start(data)["id"]
    await _say(f"{person['name']} için {'yayınlar taranıyor' if _only_pubs(ask) else 'profil çıkarılıyor'}. "
               "Birkaç dakika sürebilir; bitince buraya yazacağım.")
    asyncio.create_task(_wait(jid, person, ask))  # beklerken başka mesajlar cevaplanır


async def _wait(jid: str, person: dict, ask: list[str]) -> None:
    from .main import JOBS
    started = time.time()
    while time.time() - started < 30 * 60:
        await asyncio.sleep(5)
        job = JOBS.get(jid)
        if job is None:
            break
        if job["done"]:
            if job.get("result"):
                async with _BUSY:
                    await _respond(job["result"], ask)
            else:
                err = next((e.get("message") for e in reversed(job["events"]) if e.get("type") == "error"), "")
                await _say(f"{person['name']} profili çıkarılamadı. {err}".strip())
            return
    await _say(f"{person['name']} profili 30 dakikada bitmedi; uygulamadan bakabilirsin.")


# ------------------------------------------------------------------ cevaplar
def _remember(result: dict) -> None:
    STATE.update(jid=result.get("job_id") or "", name=(result.get("profile") or {}).get("name", ""), messages=[], at=time.time())


async def _respond(result: dict, asks: list[str]) -> None:
    """İstekler sırayla: "yayınlar" ve "profil" kayıttan; diğerleri (dersler, projeler, tezler…) asistana soru olarak."""
    _remember(result)
    for a in asks:
        if kind := _kind(a):
            await _reply_result(result, kind)
        else:
            await _say(f"\"{a}\" tanınmadı. İstenebilenler: {TABS}. Örnekler için: @akademikIz yardım")


async def _reply_result(result: dict, ask: str) -> None:
    _remember(result)
    p = result.get("profile") or {}
    head = " ".join(x for x in (p.get("title"), p.get("name")) if x)
    where = p.get("institution") or ""
    pubs = sorted(result.get("publications") or [], key=lambda x: (x.get("year") or 0), reverse=True)
    if ask == "pubs":
        lines = []
        for x in pubs[:15]:
            line = f"• {x.get('year') or '?'} · {x.get('title', '').strip()}"
            if x.get("venue"):
                line += f" — {x['venue']}"
            if x.get("doi"):
                line += f"\n  https://doi.org/{x['doi']}"
            lines.append(line)
        more = f"\n…toplam {len(pubs)} yayın; tamamı uygulamada." if len(pubs) > 15 else ""
        await _say(f"{head}{' — ' + where if where else ''}\nSon yayınlar ({len(pubs)}):\n" + ("\n".join(lines) or "Yayın bulunamadı.") + more)
        return
    if ask == "score":
        await _say(f"{head}: doçentlik ve teşvik puanı uygulamada hesaplanıyor (profil → Puan sistemi).")
        return
    if ask in LABELS:
        rows = _section(result, ask)
        title = f"{head} — {LABELS[ask]}"
        if not rows:
            await _say(f"{title}: kayıtlı profilde yok." + (" Profil yalnız yayınlarla taranmış; uygulamadan tam profil çıkar." if result.get("light") else ""))
            return
        shown, n = rows[:30], sum(not r.startswith("*") for r in rows)
        more = f"\n…toplam {n}; tamamı uygulamada." if len(rows) > len(shown) else ""
        await _say(f"{title} ({n}):\n" + "\n".join(shown) + more)
        return
    links = p.get("links") or {}
    parts = [f"{head}", where, p.get("department") or ""]
    if p.get("interests"):
        parts.append("Alanlar: " + ", ".join(p["interests"][:8]))
    parts.append(f"Yayın: {len(pubs)}" + (f" (son: {pubs[0].get('year')})" if pubs and pubs[0].get("year") else ""))
    if links.get("yok"):
        parts.append(f"YÖK: {links['yok']}")
    if links.get("orcid"):
        parts.append(f"ORCID: https://orcid.org/{links['orcid']}")
    parts.append("Daha fazlası için: yayınlar, dersler, tezler, projeler, patentler… (yardım)")
    await _say("\n".join(x for x in parts if x))


def _section(result: dict, kind: str) -> list[str]:
    """Profil sekmesinin satırları; birden çok bölümü olan sekmeler (Akademik geçmiş, Projeler, Ekstra bilgi) birleştirilir."""
    yok = (result.get("profile") or {}).get("yok") or {}
    if kind == "career":
        return _titled("Kariyer", _part(result, "career")) + _titled("Eğitim", _part(result, "education")) + \
            _titled("İdari görevler", _part(result, "admin")) + _titled("Editörlük ve hakemlik", _part(result, "service")) + _titled("Deneyim", _part(result, "experience"))
    if kind == "projects":
        rows = _part(result, "projects")
        for x in yok.get("tr_projects") or []:
            bits = [x.get("title", ""), " · ".join(str(v) for v in (x.get("year"), x.get("group"), x.get("number"), x.get("role")) if v)]
            rows.append("• " + " — ".join(b for b in bits if b) + (f"\n  {x['url']}" if x.get("url") else ""))
        return rows
    if kind == "theses":
        rows = _part(result, "theses")
        known = " ".join(fold(r) for r in rows)
        for x in (yok.get("tez_merkezi") or {}).get("advised") or []:
            if x.get("title") and fold(x["title"])[:40] not in known:
                rows.append("• " + " — ".join(str(v) for v in (x.get("year"), x["title"], x.get("type"), x.get("university")) if v))
        return rows
    if kind == "collab":
        rows = [f"• {c.get('name', '')} — {' · '.join(v for v in (c.get('title'), c.get('institution')) if v)}" for c in yok.get("collaborators") or []]
        firms = [f"• {x.get('name', '')} — {len(x.get('evidence') or [])} kanıt ({', '.join(sorted({e.get('type', '') for e in x.get('evidence') or []}))})"
                 for x in result.get("industry") or [] if x.get("name")]
        return _titled("Akademisyenler", rows) + _titled("Firmalar", firms)
    if kind == "extra":
        p = result.get("profile") or {}
        ints = [f"• {x}" for x in p.get("interests") or []]
        return _titled("İlgi alanları", ints) + _titled("Ödüller", _part(result, "awards")) + \
            _titled("Üyelikler", _part(result, "memberships")) + _titled("Sanatsal faaliyetler", _part(result, "art"))
    return _part(result, kind)


def _titled(title: str, rows: list[str]) -> list[str]:
    return [f"*{title}*"] + rows if rows else []


def _part(result: dict, kind: str) -> list[str]:
    """Tek YÖK bölümünün satırları (en yeni önce)."""
    yok = (result.get("profile") or {}).get("yok") or {}
    sec = (yok.get("sections") or {}).get(kind) or (yok.get(kind) if kind in ("education", "career") else None) or []
    out = []
    def year(x):  # sıralama: satırdaki en büyük yıl
        found = re.findall(r"(?:19|20)\d{2}", " ".join(str(v) for v in x.values() if isinstance(v, str)))
        return max(found) if found else ""
    if sec and all("title" in x for x in sec):  # yeni YÖK biçimi: başlık + etiketler + ayrıntı
        for x in sorted(sec, key=year, reverse=True) if kind in ("courses", "theses") else sec:
            bits = [x.get("title", ""), " · ".join(x.get("labels") or []), x.get("detail", ""), x.get("extra", "")]
            out.append("• " + " — ".join(b for b in bits if b) + (f"\n  {x['url']}" if x.get("url") else ""))
    elif kind == "courses":
        for x in sorted(sec, key=lambda x: x.get("Dönem", ""), reverse=True):
            out.append(f"• {x.get('Dönem', '')} · {x.get('Ders Adı', '')} ({x.get('group', '')}, {x.get('Dili', '')}, {x.get('Saat', '')} saat)")
    elif kind == "theses":
        for x in sorted(sec, key=lambda x: x.get("Yıl", ""), reverse=True):
            line = f"• {x.get('Yıl', '')} · {x.get('Tez Adı', '')} — {x.get('Hazırlayan Ad Soyad', '')} ({x.get('group', '')})"
            out.append(line + (f"\n  {x['url']}" if x.get("url") else ""))
    elif kind in ("admin", "education", "career"):
        for x in sec:
            out.append("• " + " · ".join(v for v in (x.get("period"), x.get("role"), x.get("place"), x.get("unit")) if v))
    else:  # projects, patents, awards, memberships, experience, art: başlık + ayrıntı satırları
        for x in sec:
            bits = [x.get("title", ""), " · ".join(x.get("labels") or []), x.get("detail", ""), x.get("extra", "")]
            out.append("• " + " — ".join(b for b in bits if b))
    if kind == "patents":  # patent taraması (uygulamadaki Patentler) sonuçları da eklenir
        seen = {fold(x.get("title", "")) for x in sec}
        for x in (result.get("patents") or {}).get("items") or []:
            if x.get("title") and fold(x["title"]) not in seen:
                seen.add(fold(x["title"]))
                bits = [x["title"], str(x.get("year") or x.get("date") or ""), x.get("number") or ""]
                out.append("• " + " — ".join(b for b in bits if b) + (f"\n  {x['url']}" if x.get("url") else ""))
    return [re.sub(r"\s+", " ", line).replace(" — ", " — ") if "\n" not in line else line for line in out if line.strip("• ")]


async def _question(text: str) -> None:
    """Son açılan kişi için yalnız istek ("tezler"): kayıttan cevaplanır."""
    from .main import _result_for
    result = await asyncio.to_thread(_result_for, STATE["jid"])
    if not result:
        STATE["jid"] = ""
        await _say("Önce bir kişi aç. Örnek: \"Serdar Müldür - dersler\"")
        return
    STATE["at"] = time.time()
    await _respond(result, [x.strip() for x in re.split(r"[,;\n]+", text) if x.strip()])
