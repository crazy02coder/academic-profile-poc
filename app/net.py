"""Scrapling tabanlı erişim katmanı.

Strateji merdiveni (her basamak bir öncekinin duvarına takıldığında devreye girer):
  1. Scrapling Fetcher  — curl_cffi ile Chrome TLS/HTTP2 parmak izi taklidi.
  2. Eksik TLS zinciri  — AIA (caIssuers) ile ara sertifika indirilir, doğrulama
                          KAPATILMADAN yeniden denenir.
  3. Scrapling StealthyFetcher — Patchright tabanlı gizli tarayıcı (418/403/429,
                          JS challenge, Cloudflare Turnstile için).
"""
from __future__ import annotations

import asyncio
import logging
import re
import shutil
import ssl
import subprocess
import tempfile
import threading
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlparse

import certifi

from .config import CACHE_DIR, curl_path, stealth_browser, hidden_process

import scrapling.fetchers  # noqa: E402,F401 - logger'ı kurması için önce import edilir

logging.getLogger("scrapling").setLevel(logging.CRITICAL)

TR_HEADERS = {"Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.6,en;q=0.5"}

WALL_STATUSES = {401, 403, 405, 418, 429, 503}
WALL_MARKERS = re.compile(
    r"cf-browser-verification|challenge-platform|cf_chl_|just a moment\.\.\.|"
    r"attention required|g-recaptcha|hcaptcha|unusual traffic|sorry/index|"
    r"captcha|access denied|request blocked|bot detected|ddos-guard",
    re.I,
)


@dataclass
class Page:
    url: str
    status: int
    html: str
    via: str  # hangi basamakla alındı
    selector: object = None  # scrapling Selector/Response
    notes: list[str] = field(default_factory=list)


def _response_html(resp) -> str:
    """Scrapling ağacı oluşmamış yanıtlar için ham HTTP gövdesini güvenle kullan."""
    try:
        html = resp.html_content
        if html:
            return str(html)
    except (TypeError, ValueError, AttributeError):
        # Scrapling can receive a valid HTTP body while lxml has no root to serialize.
        pass
    body = getattr(resp, "body", b"") or b""
    if isinstance(body, str):
        return body
    try:
        return bytes(body).decode(getattr(resp, "encoding", None) or "utf-8", errors="replace")
    except (TypeError, ValueError):
        return ""


def wall_reason(status: int, html: str) -> str | None:
    """Sayfanın bir bot duvarı / engel olup olmadığını sezgisel olarak belirler."""
    if status in WALL_STATUSES:
        return f"HTTP {status}"
    head = html[:20000]
    if len(html) < 4000 and WALL_MARKERS.search(head):
        return "challenge sayfası"
    if re.search(r"<title>\s*(just a moment|attention required|access denied)", head, re.I):
        return "challenge sayfası"
    return None


SOFT_404 = re.compile(r"(?i)(aradığınız sayfa bulunamadı|sayfa bulunamadı|page not found|404 not found|"
                      r"the page you (?:are looking for|requested) (?:could not be found|does not exist)|"
                      r"sayfa mevcut değil|böyle bir sayfa yok)")


def soft_404(html: str) -> bool:
    """Genel yumuşak 404 tespiti: başlıkta ya da kısa gövdenin başında 'bulunamadı' ifadesi."""
    head = re.sub(r"<[^>]+>", " ", html[:200000])
    title = re.search(r"(?is)<title>(.*?)</title>", html[:20000])
    if title and SOFT_404.search(title.group(1)):
        return True
    text = re.sub(r"\s+", " ", head)
    return bool(SOFT_404.search(text)) and len(text) < 40000 and text.count(" ") < 4000


# --------------------------------------------------------------------------- TLS
_bundle_cache: dict[str, str] = {}
_GLOBAL_BUNDLE = CACHE_DIR / "ca-augmented.pem"  # certifi + keşfedilen tüm ara sertifikalar
_BUNDLE_LOCK = threading.RLock()
_PEM_CERT = re.compile(r"-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----", re.S)


def _certificate_info(pem: str) -> dict:
    with tempfile.NamedTemporaryFile("w", suffix=".pem", delete=False) as fh:
        fh.write(pem)
        path = fh.name
    try:
        return ssl._ssl._test_decode_cert(path)  # noqa: SLF001
    finally:
        Path(path).unlink(missing_ok=True)


def _intermediate_info(pem: str) -> dict | None:
    """Leaf ve kendinden imzalı kökler ortak güven paketine eklenmez."""
    try:
        decoded = _certificate_info(pem)
        if not decoded.get("subject") or decoded.get("issuer") == decoded["subject"]:
            return None
        # Ayrı, yalnız ayrıştırma amaçlı store: get_ca_certs CA olmayan leaf'i dışlar.
        # Bu context herhangi bir ağ bağlantısında/güven kararında kullanılmaz.
        inspection = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        inspection.load_verify_locations(cadata=pem)
        return decoded if inspection.get_ca_certs() else None
    except (ssl.SSLError, ValueError):
        return None


def _issuer_certificates(data: bytes) -> list[str]:
    """AIA tek DER/PEM sertifika veya PKCS#7 (.p7c) zincir paketi döndürebilir."""
    text = data.decode("ascii", errors="ignore")
    blocks = _PEM_CERT.findall(text)
    if blocks:
        return blocks[:32]
    try:
        pem = ssl.DER_cert_to_PEM_cert(data)
        _certificate_info(pem)
        return [pem]
    except (ssl.SSLError, ValueError):
        pass
    executable = shutil.which("openssl")
    if not executable:
        raise RuntimeError("PKCS#7 AIA paketi için OpenSSL komutu bulunamadı")
    result = subprocess.run(
        [executable, "pkcs7", "-inform", "PEM" if b"-----BEGIN" in data[:80] else "DER", "-print_certs"],
        input=data, capture_output=True, timeout=10, check=True, **hidden_process(),
    )
    blocks = _PEM_CERT.findall(result.stdout.decode("ascii", errors="ignore"))
    if not blocks:
        raise RuntimeError("AIA yanıtında sertifika bulunamadı")
    return blocks[:32]


def _aia_chain(host: str, port: int = 443, depth: int = 3) -> list[str]:
    """Sunucunun göndermediği ara sertifikaları AIA caIssuers üzerinden indirir.

    Yalnızca *eksik halkayı tamamlamak* için kullanılır; güven kararı yine
    certifi kök sertifikalarıyla curl tarafından verilir.
    """
    pem = ssl.get_server_certificate((host, port), timeout=10)
    pending = [(_certificate_info(pem), 0)]
    chain, seen, fetched = [], set(), {}
    for decoded, level in pending:
        if level >= depth or decoded.get("issuer") == decoded.get("subject"):
            continue
        for issuer_url in (decoded.get("caIssuers") or ())[:3]:
            if urlparse(issuer_url).scheme not in {"http", "https"}:
                continue
            if issuer_url not in fetched:
                try:
                    with urllib.request.urlopen(issuer_url, timeout=10) as resp:  # noqa: S310 - public CA AIA
                        data = resp.read(1_000_001)
                    if len(data) > 1_000_000:
                        raise ValueError("AIA yanıtı fazla büyük")
                    fetched[issuer_url] = _issuer_certificates(data)
                except (OSError, ValueError, RuntimeError, subprocess.SubprocessError):
                    # Üst zincir okunamazsa önceden bulunan geçerli ara sertifikayı kaybetme.
                    fetched[issuer_url] = []
            for candidate in fetched[issuer_url]:
                candidate = candidate.strip() + "\n"
                if candidate in seen:
                    continue
                info = _intermediate_info(candidate)
                if not info or info.get("subject") != decoded.get("issuer"):
                    continue
                seen.add(candidate)
                chain.append(candidate)
                pending.append((info, level + 1))
    return chain


_ROOTS: list = []


def _root_subjects() -> list:
    if not _ROOTS:
        context = ssl.create_default_context(cafile=certifi.where())
        _ROOTS.extend(tuple(tuple(x) for x in c["subject"]) for c in context.get_ca_certs())
    return _ROOTS


def augmented_bundle() -> str | None:
    return str(_GLOBAL_BUNDLE) if _GLOBAL_BUNDLE.exists() else None


def repaired_bundle(url: str) -> str:
    """Eksik ara sertifikayı ortak pakete ekler; tüm alt alan adları bundan yararlanır."""
    host = urlparse(url).hostname or ""
    with _BUNDLE_LOCK:
        if host in _bundle_cache:
            return _bundle_cache[host]
    chain = _aia_chain(host, urlparse(url).port or 443)
    if not chain:
        raise RuntimeError("AIA ile ara sertifika bulunamadı")
    with _BUNDLE_LOCK:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        roots = Path(certifi.where()).read_text()
        current = _GLOBAL_BUNDLE.read_text() if _GLOBAL_BUNDLE.exists() else ""
        trusted = _root_subjects()
        extra = []
        for candidate in [*_PEM_CERT.findall(current), *chain]:
            candidate = candidate.strip()
            info = candidate not in roots and candidate not in extra and _intermediate_info(candidate)
            # Güvenilen bir kökün çapraz imzalı kopyası eklenirse OpenSSL ölü (eski köke giden) yolu seçebiliyor.
            if info and info.get("subject") not in trusted:
                extra.append(candidate)
        # Her onarımda kök güveni certifi'den kurulur; geçmişte indirilen kök/leaf kalmaz.
        content = roots + "\n" + "\n".join(extra) + "\n"
        if content != current:
            temporary = _GLOBAL_BUNDLE.with_suffix(".tmp")
            temporary.write_text(content)
            temporary.replace(_GLOBAL_BUNDLE)
        _bundle_cache[host] = str(_GLOBAL_BUNDLE)
    return str(_GLOBAL_BUNDLE)


def _is_cert_error(exc: Exception) -> bool:
    text = f"{type(exc).__name__} {exc}"
    return "Certificate" in text or "curl: (60)" in text or "SSL certificate" in text


# ----------------------------------------------------------------------- fetchers
async def fetch_static(url: str, log=None, timeout: int = 20) -> Page:
    """Scrapling AsyncFetcher (+ gerekirse AIA ile TLS onarımı)."""
    from scrapling.fetchers import AsyncFetcher

    host = urlparse(url).hostname or ""
    kwargs = dict(impersonate="chrome", stealthy_headers=True, timeout=timeout, retries=1, follow_redirects=True,
                  headers=TR_HEADERS)
    bundle = _bundle_cache.get(host) or augmented_bundle()
    if bundle:
        kwargs["verify"] = curl_path(bundle)
    try:
        resp = await AsyncFetcher.get(url, **kwargs)
    except Exception as exc:  # noqa: BLE001
        if not _is_cert_error(exc) or host in _bundle_cache:
            raise
        if log:
            await log("TLS zinciri eksik (sunucu ara sertifikayı göndermiyor) → AIA ile tamamlanıyor, doğrulama açık kalıyor.")
        kwargs["verify"] = curl_path(await asyncio.to_thread(repaired_bundle, url))
        resp = await AsyncFetcher.get(url, **kwargs)
    return Page(url=str(resp.url), status=resp.status, html=_response_html(resp), via="scrapling.fetcher", selector=resp)


# Hosts that answer a plain request and refuse one dressed up as Chrome (HTTP 429).
PLAIN_HOSTS = {"scholar.google.com"}


async def fetch_plain(url: str, timeout: int = 25) -> Page:
    """An ordinary curl request under curl's own name; it does not pretend to be a browser."""
    proc = await asyncio.create_subprocess_exec(
        "curl", "-sS", "-L", "--compressed", "--proto", "=https", "--proto-redir", "=https", "--max-time", str(timeout),
        "-w", "\n%{http_code} %{url_effective} %{content_type}", "--url", url,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, **hidden_process())
    out, err = await proc.communicate()
    if proc.returncode:
        raise RuntimeError(f"curl {proc.returncode}: {err.decode(errors='replace')[:120]}")
    body, _, tail = out.rpartition(b"\n")
    status, final, kind = (tail.decode("utf-8", errors="replace").split(" ", 2) + ["", ""])[:3]
    charset = re.search(r"charset=[\"']?([\w-]+)", kind, re.I)  # Scholar answers in ISO-8859-1, not UTF-8
    try:
        html = body.decode(charset[1] if charset else "utf-8", errors="replace")
    except LookupError:
        html = body.decode("utf-8", errors="replace")
    return Page(url=final or url, status=int(status), html=html, via="curl", selector=parse(html, final or url))


def _stealth_sync(url: str, wait_selector: str | None = None, solve_cf: bool = False) -> Page:
    from scrapling.fetchers import StealthyFetcher

    kwargs = dict(headless=True, network_idle=True, timeout=30000 if not solve_cf else 60000, block_webrtc=True, hide_canvas=True,
                  locale="tr-TR", extra_headers=TR_HEADERS, solve_cloudflare=solve_cf)
    if wait_selector:
        kwargs["wait_selector"] = wait_selector
    resp = StealthyFetcher.fetch(url, **stealth_browser(), **kwargs)
    return Page(url=str(resp.url), status=resp.status, html=_response_html(resp),
                via="scrapling.stealthy+cloudflare" if solve_cf else "scrapling.stealthy", selector=resp)


_STEALTH: dict = {"session": None, "loop": None, "lock": None}


async def _stealth_session():
    """Tek, kalıcı Scrapling AsyncStealthySession: tarayıcı her sayfa için yeniden açılmaz (≈3–4 sn kazanç)."""
    from scrapling.fetchers import AsyncStealthySession

    loop = asyncio.get_running_loop()
    if _STEALTH["loop"] is not loop:
        _STEALTH.update(session=None, loop=loop, lock=asyncio.Lock())
    async with _STEALTH["lock"]:
        if _STEALTH["session"] is None:
            sess = AsyncStealthySession(**stealth_browser(), headless=True, network_idle=True, timeout=30000, block_webrtc=True,
                                        hide_canvas=True, locale="tr-TR", extra_headers=TR_HEADERS, max_pages=4)
            await sess.start()
            _STEALTH["session"] = sess
    return _STEALTH["session"]


async def close_stealth():
    sess = _STEALTH.get("session")
    _STEALTH["session"] = None
    if sess is not None:
        try:
            await sess.close()
        except Exception:  # noqa: BLE001
            pass


async def fetch_stealth(url: str, wait_selector: str | None = None, solve_cf: bool = False) -> Page:
    try:
        sess = await _stealth_session()
        kw = {"solve_cloudflare": solve_cf, "timeout": 60000 if solve_cf else 30000}
        if wait_selector:
            kw["wait_selector"] = wait_selector
        resp = await sess.fetch(url, **kw)
        return Page(url=str(resp.url), status=resp.status, html=_response_html(resp),
                    via="scrapling.stealthy+cloudflare" if solve_cf else "scrapling.stealthy", selector=resp)
    except Exception:  # noqa: BLE001 - oturum bozulduysa sıfırla, tek seferlik tarayıcıyla dene
        await close_stealth()
        return await asyncio.to_thread(_stealth_sync, url, wait_selector, solve_cf)


_PAGE_CACHE: dict[str, tuple[float, "Page"]] = {}
PAGE_TTL = 300  # sn — aynı sayfa birkaç dakika içinde tekrar istenirse ağa çıkılmaz


async def fetch_smart(url: str, log=None, allow_stealth: bool = True, allow_cloudflare: bool = False) -> Page:
    import time as _t

    hit = _PAGE_CACHE.get(url)
    if hit and _t.time() - hit[0] < PAGE_TTL:
        return hit[1]
    page = await _fetch_smart(url, log, allow_stealth, allow_cloudflare)
    if page.status < 400 and soft_404(page.html):
        page.status = 404  # "200" dönüp "sayfa bulunamadı" diyen sayfalar (eski arama indeksi, silinmiş içerik)
    if page.status < 400 and not wall_reason(page.status, page.html):
        if len(_PAGE_CACHE) > 500:
            _PAGE_CACHE.clear()
        _PAGE_CACHE[url] = (_t.time(), page)
    return page


async def _fetch_smart(url: str, log=None, allow_stealth: bool = True, allow_cloudflare: bool = False) -> Page:
    """Merdiven: statik → (duvar ise) stealth. Duvarlar loglanır, akış kırılmaz."""
    page: Page | None = None
    try:
        plain = (urlparse(url).hostname or "") in PLAIN_HOSTS
        page = await (fetch_plain(url) if plain else fetch_static(url, log=log))
        reason = wall_reason(page.status, page.html)
        if not reason:
            return page
        if log:
            await log(f"Duvar tespit edildi ({reason}) → Scrapling StealthyFetcher (Patchright) devreye giriyor.")
    except Exception as exc:  # noqa: BLE001
        if log:
            await log(f"Statik erişim başarısız ({type(exc).__name__}) → gizli tarayıcı deneniyor.")
    if not allow_stealth:
        if page:
            return page
        raise RuntimeError("statik erişim başarısız")
    stealth = await fetch_stealth(url)
    reason = wall_reason(stealth.status, stealth.html)
    if reason and allow_cloudflare:
        if log:
            await log(f"Stealth sonrası hâlâ duvar ({reason}) → Cloudflare/Turnstile çözücüyle son deneme (yavaş).")
        stealth = await fetch_stealth(url, solve_cf=True)
        reason = wall_reason(stealth.status, stealth.html)
    if reason and page is not None:
        stealth.notes.append(f"stealth sonrası hâlâ {reason}")
    return stealth


def parse(html: str, url: str):
    from scrapling.parser import Selector

    return Selector(html, url=url)
