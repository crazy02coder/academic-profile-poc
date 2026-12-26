"""Kalıcı sohbet geçmişi ve profil sonuçları (data/chats, runs/)."""
from __future__ import annotations

import functools
import hashlib
import json
import re
import time
import uuid
from collections import Counter
from urllib.parse import parse_qsl, urlparse

from . import identity, shared_cache
from .config import ROOT, RUNS_DIR
from .text import fold, name_tokens

CHATS_DIR = ROOT / "data" / "chats"
PROFILES_DIR = ROOT / "data" / "profiles"  # ortak depoya giden profil kopyaları (yök-kimliği / adres özeti adıyla)
ORCID_RE = re.compile(r"\d{4}-\d{4}-\d{4}-\d{3}[\dXx]")
YOK_ID_RE = re.compile(r"author(?:Guid)?Id=([0-9A-Fa-f]+)")


def _now() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def _safe(cid: str) -> str:
    if not re.fullmatch(r"[a-f0-9]{8,32}", cid or ""):
        raise ValueError("geçersiz kimlik")
    return cid


def create(job_id: str, result: dict) -> dict:
    prof = result["profile"]
    chat = {"id": uuid.uuid4().hex[:12], "job_id": job_id, "name": prof.get("name"), "title": prof.get("title"),
            "institution": prof.get("institution"), "papers": result.get("unique_count", 0),
            "created": _now(), "updated": _now(), "messages": []}
    save(chat)
    return chat


def names_clash(a: str | None, b: str | None) -> bool:
    """Two names without one common word are two people; a changed surname or a missing first name is not a clash."""
    a, b = set(name_tokens(a or "")), set(name_tokens(b or ""))
    return bool(a and b and not a & b)


@functools.lru_cache(maxsize=512)
def clean_institution(text: str) -> str:
    """"Social Media OSTİM Teknik Üniversitesi" -> "OSTİM Teknik Üniversitesi": old records took it from a page title."""
    from . import yokdir
    from .patents import UNI_WORDS, _norm, _university_of
    rows = (yokdir._stale("universities2") or []) if text else []
    known = _university_of(text, [(u["name"], set(_norm(u["name"]).split()) - UNI_WORDS) for u in rows])
    if not known or len(_norm(known).split()) >= len(_norm(text).split()):
        return text
    return yokdir.tr_title(known)


def apply_yok_identity(result: dict, name: str, university: str, department: str) -> bool:
    """Name, university and department as YÖK lists them now, over what an old scan guessed. True when something changed."""
    from .discover import tr_title
    prof = result.get("profile") or {}
    if names_clash(prof.get("name"), name):
        return False
    before = [prof.get(k) for k in ("name", "institution", "department")]
    if set(name_tokens(prof.get("name") or "")) < set(name_tokens(name or "")):
        prof["name"] = name  # YÖK has the full name
        # Papers were gathered under the shorter name: a namesake's ("Gökhan Topal" for "Bahattin Gökhan Topal") are sorted out again
        from .dedup import drop_homonyms
        result["publications"], dropped = drop_homonyms(result.get("publications") or [], name)
        if dropped:
            result["unique_count"] = len(result["publications"])
            result["by_source"] = dict(Counter(s for p in result["publications"] for s in set(p.get("sources") or [])))
    for field, value in (("institution", university), ("department", department)):
        source = ((prof.get("provenance") or {}).get(field) or {}).get("source")
        if value and fold(value) != fold(prof.get(field) or "") and (source != "yok" or not prof.get(field)):
            prof[field] = tr_title(value)
            prof.setdefault("provenance", {})[field] = {"source": "yok", "url": (prof.get("links") or {}).get("yok", "")}
            (prof.get("verification") or {}).pop(field, None)
    return before != [prof.get(k) for k in ("name", "institution", "department")]


def same_person(a: dict, b: dict) -> bool:
    """Önce YÖK/ORCID; ad+kurum yedeğinde bölüm ve kişi sayfası çelişkisini reddet."""
    if names_clash(a.get("name"), b.get("name")):
        return False  # an old record tied to someone else's YÖK page
    def ids(prof: dict) -> tuple[str, str]:
        links = prof.get("links") or {}
        yok = YOK_ID_RE.search(links.get("yok") or "")
        orcid = ORCID_RE.search(f"{prof.get('orcid') or ''} {links.get('orcid') or ''}")
        return (yok[1].upper() if yok else "", orcid[0].upper() if orcid else "")
    for x, y in zip(ids(a), ids(b)):
        if x and y:
            return x == y
    name_a, name_b = fold(a.get("name") or ""), fold(b.get("name") or "")
    inst_a, inst_b = fold(a.get("institution") or ""), fold(b.get("institution") or "")
    if not (name_a and name_a == name_b and inst_a and inst_b and (inst_a in inst_b or inst_b in inst_a)):
        return False
    dept_a, dept_b = fold(a.get("department") or ""), fold(b.get("department") or "")
    if dept_a and dept_b and dept_a not in dept_b and dept_b not in dept_a:
        return False

    def individual_page(profile):
        try:
            url = urlparse(profile.get("source_url") or "")
            path = url.path.rstrip("/")
            if url.scheme in ("http", "https") and url.hostname and path:
                # Parameter order, protocol and fragment do not define a person;
                # actual query values may (e.g. /person?id=123).
                return url.hostname.lower(), path, tuple(sorted(parse_qsl(url.query)))
        except ValueError:
            pass
        return None

    page_a, page_b = individual_page(a), individual_page(b)
    if page_a and page_b and page_a != page_b:
        return False
    return True


def find_same(prof: dict) -> dict | None:
    """Bu kişinin mevcut kaydı (yeni bir profil, kayıt çoğaltmak yerine onun üzerine yazılır)."""
    for chat in list_all():
        other = load_result(chat["job_id"])
        if other and same_person(prof, other.get("profile") or {}):
            return chat
    return None


def remap_citations(messages: list[dict], old: dict, new: dict) -> list[dict]:
    """[P#] yayın listesindeki sıradır; liste değişince eski cevaplar başka yayını göstermesin.

    Yayın yeni listede varsa numarası güncellenir, yoksa atıf yerine yayının adı yazılır."""
    def doi(p: dict) -> str:
        return (p.get("doi") or "").lower().replace("https://doi.org/", "")
    before = {p.get("id"): p for p in old.get("publications") or []}
    now: dict[str, str] = {}
    for p in new.get("publications") or []:
        for key in (doi(p), fold(p.get("title") or "")):
            if key:
                now.setdefault(key, p.get("id"))

    def swap(m: re.Match) -> str:
        p = before.get(m[1])
        if not p:
            return m[0]
        found = now.get(doi(p)) or now.get(fold(p.get("title") or ""))
        return f"[{found}]" if found else f"“{p.get('title')}”"
    return [{**m, "content": re.sub(r"\[(P\d+)\]", swap, m["content"])} if m.get("role") == "assistant" else m for m in messages]


def refresh(cid: str, job_id: str, result: dict) -> dict:
    """Yenilenen profilin özet alanlarını mevcut sohbete yazar (mesajlar korunur); sohbet silinmişse yenisini açar."""
    chat = load(cid) if cid else None
    if not chat:
        return create(job_id, result)
    old = load_result(chat["job_id"])
    if old:
        chat["messages"] = remap_citations(chat["messages"], old, result)
    prof = result["profile"]
    chat.update(name=prof.get("name"), title=prof.get("title"), institution=prof.get("institution"),
                papers=result.get("unique_count", 0))
    save(chat)
    return chat


def save(chat: dict):
    CHATS_DIR.mkdir(parents=True, exist_ok=True)
    chat["updated"] = _now()
    (CHATS_DIR / f"{_safe(chat['id'])}.json").write_text(json.dumps(chat, ensure_ascii=False, indent=1))


def load(cid: str) -> dict | None:
    from . import hogwarts
    p = CHATS_DIR / f"{_safe(cid)}.json"
    if cid == hogwarts.CHAT_ID and not p.exists():
        return hogwarts.chat()
    return json.loads(p.read_text()) if p.exists() else None


def delete(cid: str) -> bool:
    p = CHATS_DIR / f"{_safe(cid)}.json"
    if p.exists():
        p.unlink()
        return True
    return False


_INTERESTS: dict[str, tuple[float, list[str]]] = {}


def _interests(job_id: str | None) -> list[str]:
    """Profilin ilgi alanları; sonuç dosyası değişmedikçe yeniden okunmaz (liste her açılışta istenir)."""
    if not job_id:
        return []
    path = RUNS_DIR / f"{_safe(job_id)}.json"
    try:
        mtime = path.stat().st_mtime
        cached = _INTERESTS.get(job_id)
        if cached and cached[0] == mtime:
            return cached[1]
        prof = json.loads(path.read_text()).get("profile") or {}
    except (OSError, ValueError):
        return []
    verified = (prof.get("verification") or {}).get("interests") or []
    values = [x.get("value") for x in verified] or prof.get("interests") or []
    _INTERESTS[job_id] = (mtime, values)
    return values


def list_all() -> list[dict]:
    from . import hogwarts
    out = []
    demo = hogwarts.chat()
    if demo and not (CHATS_DIR / f"{demo['id']}.json").exists():  # canlı test kurumunun hazır profili (sohbet edilince dosyadan)
        out.append({k: demo.get(k) for k in ("id", "job_id", "name", "title", "institution", "papers", "created", "updated")}
                   | {"messages": 0, "preview": "", "interests": (hogwarts.result(demo["job_id"]) or {}).get("profile", {}).get("interests", [])})
    if not CHATS_DIR.exists():
        return out
    for p in CHATS_DIR.glob("*.json"):
        try:
            c = json.loads(p.read_text())
        except ValueError:
            continue
        first_q = next((m["content"] for m in c["messages"] if m["role"] == "user"), "")
        out.append({k: c.get(k) for k in ("id", "job_id", "name", "title", "institution", "papers", "created", "updated")}
                   | {"messages": len(c["messages"]), "preview": first_q[:80], "interests": _interests(c.get("job_id"))})
    return sorted(out, key=lambda c: c["updated"], reverse=True)


def save_result(job_id: str, result: dict, share: bool = True):
    from .dedup import clean_theses, merge_same_works
    clean_theses(result)
    merge_same_works(result)
    RUNS_DIR.mkdir(exist_ok=True)
    (RUNS_DIR / f"{_safe(job_id)}.json").write_text(json.dumps(result, ensure_ascii=False, indent=1, default=str))
    if share:  # git'ten alınan kayıt geri gönderilmez
        share_result(result)


def profile_key(url: str) -> str:
    """Profil adresinin ortak depodaki adı: YÖK bağlantısında 16 haneli kimlik, değilse adresin özeti."""
    url = str(url or "").strip().rstrip("/")
    if not url:
        return ""
    if m := re.search(r"author(?:Guid)?Id=([0-9A-Fa-f]{16})", url):
        return "yok-" + m.group(1).upper()
    return "url-" + hashlib.sha1(url.lower().encode()).hexdigest()[:16]


def _result_urls(result: dict) -> list[str]:
    prof, inp = result.get("profile") or {}, result.get("input") or {}
    return [u for u in ((prof.get("links") or {}).get("yok"), inp.get("yok_url"), inp.get("url"), prof.get("source_url")) if u]


def share_result(result: dict) -> None:
    """Tam profili ortak depoya koyar: ilk adresin adıyla tam kayıt, diğer adresler için ona yönlendiren kısa kayıt.
    Sohbet bilgisi gitmez. Yalnız yayınları taranmış (light) kayıt, aynı kişinin tam kaydının üstüne yazılmaz."""
    keys = list(dict.fromkeys(k for k in map(profile_key, _result_urls(result)) if k))
    if not keys:
        return
    try:
        PROFILES_DIR.mkdir(parents=True, exist_ok=True)
        body = {k: v for k, v in result.items() if k not in ("job_id", "chat_id")}
        main = PROFILES_DIR / f"{keys[0]}.json"
        if result.get("light") and main.is_file():
            try:
                if not (json.loads(main.read_text(encoding="utf-8")).get("result") or {}).get("light"):
                    return
            except (OSError, ValueError):
                pass
        main.write_text(json.dumps({"ts": time.time(), "result": body}, ensure_ascii=False, default=str))
        shared_cache.wrote(main)
        for other in keys[1:]:
            alias = PROFILES_DIR / f"{other}.json"
            alias.write_text(json.dumps({"ts": time.time(), "alias": keys[0]}))
            shared_cache.wrote(alias)
    except (OSError, TypeError, ValueError):
        pass


def recent_profile(result: dict) -> dict | None:
    """Profilde Yenile: git'teki kopya yereldekinden yeni ve en çok 7 gün önce çıkarılmışsa (başka bilgisayar az önce
    tazelemiş) o döner; değilse None → kaynaklardan yeniden toplanır."""
    for key in dict.fromkeys(k for k in map(profile_key, _result_urls(result)) if k):
        path = PROFILES_DIR / f"{key}.json"
        if not shared_cache.recent(path):
            continue
        try:
            saved = json.loads(path.read_text(encoding="utf-8"))
            if saved.get("alias"):
                path = PROFILES_DIR / f"{saved['alias']}.json"
                if not shared_cache.recent(path):
                    continue
                saved = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        body = saved.get("result")
        if isinstance(body, dict) and (result.get("light") or not body.get("light")):
            identity.clean_links(body.get("profile"))
            return body
    return None


def shared_profile(urls, light_ok: bool = False) -> dict | None:
    """Yerelde olmayan profilin ortak depodaki kaydı (yerel kopya → git); yoksa None. Tam profil istenirken yalnız
    yayınları taranmış kayıt kabul edilmez."""
    for key in dict.fromkeys(k for k in map(profile_key, urls) if k):
        for _ in range(2):  # kısa kayıt bir kez yönlendirir
            path = PROFILES_DIR / f"{key}.json"
            if not shared_cache.local(path):
                break
            try:
                saved = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                break
            if saved.get("alias"):
                key = saved["alias"]
                continue
            if isinstance(saved.get("result"), dict) and (light_ok or not saved["result"].get("light")):
                identity.clean_links(saved["result"].get("profile"))
                return saved["result"]
            break
    return None


def load_result(job_id: str) -> dict | None:
    from . import hogwarts
    demo = hogwarts.result(job_id)
    if demo:
        return demo
    p = RUNS_DIR / f"{_safe(job_id)}.json"
    if not p.exists():
        return None
    from .dedup import clean_theses, merge_same_works
    result = json.loads(p.read_text())
    scholar = ((result.get("recon") or {}).get("sources_meta") or {}).get("scholar") or {}
    if scholar.get("mode") == "search":
        scholar["citations"] = None  # the sum of a few name-search hits, not the person's Scholar citations
    if (prof := result.get("profile") or {}).get("institution"):
        prof["institution"] = clean_institution(prof["institution"])
    merge_same_works(result)
    identity.clean_links(result.get("profile"))
    return clean_theses(result)  # older records: theses of namesakes are dropped on reading


def delete_result(job_id: str):
    p = RUNS_DIR / f"{_safe(job_id)}.json"
    if p.exists():
        p.unlink()
