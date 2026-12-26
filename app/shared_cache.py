"""Ortak kayıt deposu (akademik-iz-data, git): yerel → git → canlı kaynak.

Okuma: modül kaydı yerelde arar; yoksa `local(path)` o tek kaydı git'ten (GitHub Pages) indirir. Orada da yoksa
modül canlı kaynağa gider. Canlı sonuç yerele yazılınca `wrote(path)` aynı kaydı git'e gönderir (arka planda,
toplu tek commit). Yerel kayıt 60 gün kendi başına kullanılır; daha eskiyse bir kez git'teki sürüme bakılır,
daha yeniyse (başka bilgisayar Yenile'ye basmış) o alınır. Açılışta toplu indirme yok; kendiliğinden kaynağa
gidilmez — kaynak yalnız kayıt hiçbir yerde yoksa ya da kullanıcı Yenile'ye basınca çağrılır.

Git yolu: data/<klasör>/<dosya> → shared/<klasör>/<dosya>. Yazma için GitHub anahtarı: AKADEMIK_IZ_DATA_TOKEN
ortam değişkeni ya da `gh auth token`; yoksa kayıt yalnız yerelde kalır. Kişisel ve lisanslı veri gönderilmez
(sohbet, kitaplık, WoS, PDF, ham sayfa).
"""
from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import logging
import os
import shutil
import subprocess
import threading
import time
from pathlib import Path

import httpx

from .config import ROOT

DATA = ROOT / "data"
BASE = os.environ.get("AKADEMIK_IZ_DATA_URL", "https://crazy02coder.github.io/akademik-iz-data/").rstrip("/") + "/shared/"
REPO = os.environ.get("AKADEMIK_IZ_DATA_REPO", "crazy02coder/akademik-iz-data")
BRANCH = "main"
LOCAL_DAYS = 60
ENABLED = os.environ.get("AKADEMIK_IZ_SHARED", "1") != "0"
# Paylaşılan klasörler (data/ altında). Gerisi (chats, library, wos, reading, sjr, remote, facts, job-log…) yerelde kalır.
ALLOW = {"yok", "atlas", "patents", "cordis-uni", "firms", "campus", "contracts", "directory", "extra", "recipes",
         "student-view", "unit_publications", "wiki", "cache", "career", "profiles", "jobs", "news"}
DENY = ("student-view/catalog/pages/", "student-view/pages/", "cache/pdf_resolve/", "cache/oa_books/", "news/person-")
# Yenile'de git'teki kopyanın kabul edildiği en büyük yaş (gün), veri türüne göre; listede olmayan klasör: 30 gün.
# Profil sık değişir (yayın), kadro dönem dönem, ders planı / Atlas / kampüs yılda bir.
RECENT_DAYS = {"profiles": 7, "yok": 30, "student-view": 90, "atlas": 90, "campus": 90, "jobs": 1, "news": 1}

log = logging.getLogger(__name__)
_LOCK = threading.Lock()
_MISS: dict[str, float] = {}  # git'te olmadığı görülen kayıtlar → zaman (10 dk tekrar sorulmaz)
_DOWN_UNTIL = 0.0  # git'e ulaşılamadı: bu zamana kadar sorulmaz
_QUEUE: dict[str, Path] = {}
_WAKE = threading.Event()
_WORKER: threading.Thread | None = None
_TOKEN: str | None = None
_TREE: dict[str, str] | None = None  # git'teki kayıtlar: ad → içerik özeti (git blob sha); bir kez alınır
_TREE_READY = threading.Event()
_TREE_NEXT = 0.0  # liste alınamadıysa bir sonraki deneme zamanı
_HTTP: httpx.Client | None = None


def _client() -> httpx.Client:
    global _HTTP
    if _HTTP is None:
        _HTTP = httpx.Client(timeout=4, follow_redirects=True, limits=httpx.Limits(max_connections=8, max_keepalive_connections=4))
    return _HTTP


def _load_tree() -> None:
    """Git'teki kayıtların listesi (veri değil, yalnız adlar ve özetler; tek istek). Listede olmayan kayıt için
    git'e hiç sorulmaz: yerelde olmayan kayıtlar beklemeden canlı kaynağa geçer."""
    global _TREE, _TREE_NEXT
    try:
        headers = {"Accept": "application/vnd.github+json", "User-Agent": "akademik-iz"}
        if token := _token():
            headers["Authorization"] = f"Bearer {token}"
        r = _client().get(f"https://api.github.com/repos/{REPO}/git/trees/{BRANCH}?recursive=1", headers=headers, timeout=15)
        r.raise_for_status()
        tree = {item["path"][7:]: item["sha"] for item in r.json().get("tree", [])
                if item.get("type") == "blob" and item.get("path", "").startswith("shared/")}
        with _LOCK:
            for rel in _QUEUE:  # bu arada yazılıp henüz gönderilmemiş olanlar
                tree.setdefault(rel, "")
            _TREE = tree
    except Exception as exc:  # noqa: BLE001 — liste yoksa tek tek indirmeye düşülür
        log.info("Ortak depo listesi alınamadı: %s", type(exc).__name__)
        _TREE_NEXT = time.time() + 120
    finally:
        _TREE_READY.set()


def _tree(wait: float = 2.0) -> dict[str, str] | None:
    """Git'teki kayıt listesi; ilk çağrıda arka planda alınır, en çok `wait` saniye beklenir."""
    global _TREE_NEXT
    if _TREE is None and time.time() >= _TREE_NEXT:
        with _LOCK:
            if _TREE_NEXT >= 0 and time.time() >= _TREE_NEXT:
                _TREE_NEXT = -1.0  # yükleniyor
                _TREE_READY.clear()
                threading.Thread(target=_load_tree, name="shared-tree", daemon=True).start()
    if _TREE is None and wait:
        _TREE_READY.wait(wait)
    return _TREE


def _blob_sha(raw: bytes) -> str:
    return hashlib.sha1(b"blob %d\0" % len(raw) + raw).hexdigest()


def key(path: Path) -> str | None:
    """Paylaşılabilir kaydın git'teki adı (shared/ altı); paylaşılmayan dosyada None."""
    try:
        rel = Path(path).resolve().relative_to(DATA.resolve()).as_posix()
    except ValueError:
        return None
    if not rel.endswith(".json") or rel.split("/", 1)[0] not in ALLOW or rel.startswith(DENY):
        return None
    if any(part.startswith("_") for part in rel.split("/")):
        return None
    return rel


def _ts(raw: bytes) -> float:
    try:
        data = json.loads(raw)
        return float(data.get("ts") or data.get("checked_at") or 0) if isinstance(data, dict) else 0.0
    except (ValueError, TypeError):
        return 0.0


def _download(rel: str) -> bytes | None:
    global _DOWN_UNTIL
    now = time.time()
    if now < _DOWN_UNTIL or now - _MISS.get(rel, 0) < 600:
        return None
    try:
        r = _client().get(BASE + rel)
    except httpx.HTTPError:
        _DOWN_UNTIL = now + 120
        return None
    if r.status_code == 200 and r.content:
        return r.content
    _MISS[rel] = now
    return None


def prefetch(paths, workers: int = 12) -> None:
    """Toplu açılışlarda (ör. fakültedeki 80 kişinin görev kaydı) yerelde olmayan kayıtları git'ten paralel indirir.
    Tek tek ve sırayla indirmek yeni bir bilgisayarda sayfayı dakikalarca bekletir. Çağıran bunu iş parçacığında
    çalıştırır (asyncio.to_thread); sonra her kayıt yerelden okunur."""
    from concurrent.futures import ThreadPoolExecutor
    todo = [Path(p) for p in paths if not Path(p).is_file() and (ENABLED and key(Path(p)))]
    if not todo:
        return
    tree = _tree()
    if tree is not None:
        todo = [p for p in todo if key(p) in tree]  # git'te olmayanlar için istek atılmaz
    if todo:
        with ThreadPoolExecutor(max_workers=min(workers, len(todo))) as pool:
            list(pool.map(local, todo))


def local(path) -> bool:
    """Kaydı yerelde hazır eder: yoksa git'ten tek dosya indirir; 60 günden eskiyse git'teki daha yeni sürümü alır.
    Dönen: kayıt şimdi yerelde var mı."""
    path = Path(path)
    rel = key(path) if ENABLED else None
    exists = path.is_file()
    if rel is None:
        return exists
    if exists:
        try:
            age = time.time() - path.stat().st_mtime
        except OSError:
            return path.is_file()
        if age < LOCAL_DAYS * 86400:
            return True
        tree = _tree()
        try:
            same = tree is not None and (rel not in tree or tree[rel] in ("", _blob_sha(path.read_bytes())))
        except OSError:
            same = True
        if same:  # git'te yok ya da aynısı var: indirmeye gerek yok
            try:
                os.utime(path)
            except OSError:
                pass
            return True
        raw = _download(rel)
        try:
            if raw and _ts(raw) > _ts(path.read_bytes()):
                path.write_bytes(raw)
            else:
                os.utime(path)  # baktık; 60 gün daha yerel kullanılır
        except OSError:
            pass
        return True
    tree = _tree()
    if tree is not None and rel not in tree:
        return False  # git'te yok: beklemeden canlı kaynağa
    raw = _download(rel)
    if not raw:
        return False
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    except OSError:
        return False
    return True


def recent(path, days: int | None = None) -> bool:
    """Yenile'de: git'teki kayıt yereldekinden yeni ve en çok `days` gün (verilmezse türün sınırı, RECENT_DAYS) önce
    alınmışsa (başka bilgisayar az önce tazelemiş) yerele alınır ve True döner; çağıran kaynağa gitmez. Değilse
    False → kaynaktan tazelenir."""
    path = Path(path)
    rel = key(path) if ENABLED else None
    if rel is None:
        return False
    if days is None:
        days = RECENT_DAYS.get(rel.split("/", 1)[0], 30)
    _MISS.pop(rel, None)
    raw = _download(rel)
    stamp = _ts(raw) if raw else 0.0
    if not stamp or time.time() - stamp > days * 86400:
        return False
    try:
        if path.is_file() and stamp <= _ts(path.read_bytes()):
            return False
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
    except OSError:
        return False
    return True


def wrote(path) -> None:
    """Canlı kaynaktan gelip yerele yazılan kaydı git'e gönderilecekler sırasına ekler (arka planda toplanır)."""
    path = Path(path)
    rel = key(path) if ENABLED else None
    if rel is None:
        return
    global _WORKER
    with _LOCK:
        _QUEUE[rel] = path
        _MISS.pop(rel, None)
        if _TREE is not None:
            _TREE[rel] = ""  # içerik özeti bilinmiyor: yerel kopya zaten en yenisi
        if _WORKER is None or not _WORKER.is_alive():
            _WORKER = threading.Thread(target=_run, name="shared-push", daemon=True)
            _WORKER.start()
    _WAKE.set()


async def read_record(path, refresh: bool = False) -> dict | None:
    """Saved {"ts", "data"} record as its data with "checked_at", or None when the caller has to ask the source.
    Normal view: local, then git. Refresh: only a git copy newer than the local one and within RECENT_DAYS."""
    path = Path(path)
    if refresh and not await asyncio.to_thread(recent, path):
        return None
    if not await asyncio.to_thread(local, path):
        return None
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
        return {**saved["data"], "checked_at": saved["ts"]}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def save_record(path, data: dict) -> dict:
    """Writes what came from the source to the local folder and queues it for git."""
    path = Path(path)
    data, stamp = {k: v for k, v in data.items() if k != "checked_at"}, time.time()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.write_text(json.dumps({"ts": stamp, "data": data}, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)
    wrote(path)
    return {**data, "checked_at": stamp}


def _token() -> str | None:
    global _TOKEN
    if _TOKEN is None:
        _TOKEN = os.environ.get("AKADEMIK_IZ_DATA_TOKEN", "").strip()
        if not _TOKEN and (gh := shutil.which("gh")):
            try:
                _TOKEN = subprocess.run([gh, "auth", "token"], capture_output=True, text=True, timeout=10).stdout.strip()
            except (OSError, subprocess.SubprocessError):
                _TOKEN = ""
    return _TOKEN or None


def _run() -> None:
    while True:
        _WAKE.wait()
        time.sleep(20)  # art arda yazılanlar tek commit'te toplansın
        _WAKE.clear()
        with _LOCK:
            batch = dict(_QUEUE)
            _QUEUE.clear()
        if not batch:
            continue
        token = _token()
        if not token:
            continue  # anahtar yok: kayıtlar yalnız yerelde
        try:
            _push(batch, token)
        except Exception as exc:  # noqa: BLE001 — gönderilemeyen kayıt yerelde kalır, sonraki yazımda yeniden denenir
            log.info("Ortak depoya yazılamadı (%d kayıt): %s", len(batch), type(exc).__name__)


def _content(path: Path) -> str | None:
    try:
        text = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return None
    return text


def _push(batch: dict[str, Path], token: str) -> None:
    api = f"https://api.github.com/repos/{REPO}"
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json", "User-Agent": "akademik-iz"}
    with httpx.Client(timeout=30, headers=headers) as gh:
        items = []
        for rel, path in batch.items():
            text = _content(path)
            if text is None:
                continue
            blob = gh.post(f"{api}/git/blobs", json={"content": base64.b64encode(text.encode()).decode(), "encoding": "base64"})
            blob.raise_for_status()
            items.append({"path": f"shared/{rel}", "mode": "100644", "type": "blob", "sha": blob.json()["sha"]})
        if not items:
            return
        for _ in range(4):  # başka bilgisayar aynı anda yazdıysa dal ilerlemiş olur: yeniden dene
            head = gh.get(f"{api}/git/ref/heads/{BRANCH}")
            head.raise_for_status()
            parent = head.json()["object"]["sha"]
            base_tree = gh.get(f"{api}/git/commits/{parent}").json()["tree"]["sha"]
            tree = gh.post(f"{api}/git/trees", json={"base_tree": base_tree, "tree": items})
            tree.raise_for_status()
            commit = gh.post(f"{api}/git/commits", json={"message": f"shared: {len(items)} kayıt", "tree": tree.json()["sha"],
                                                         "parents": [parent]})
            commit.raise_for_status()
            moved = gh.patch(f"{api}/git/refs/heads/{BRANCH}", json={"sha": commit.json()["sha"]})
            if moved.status_code < 300:
                return
            time.sleep(2)
        moved.raise_for_status()
