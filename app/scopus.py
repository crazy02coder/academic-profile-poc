"""Penceresiz WebKit ve Chromium ile Scopus sayfaları ve ORCID'deki Scopus kayıtları."""
from __future__ import annotations

import asyncio
import secrets
import sys
from pathlib import Path
from contextlib import asynccontextmanager, suppress
import json
import time
import re
from urllib.parse import urljoin, urlparse

import httpx
from scrapling import Selector

from .config import ROOT
from .sources import ORCID_API, record
from .text import clean, fold

BASE = 'https://www.scopus.com'
EID = re.compile(r'2-s2\.0-\d+')
CACHE = ROOT / 'data' / 'scopus'
_GATE = asyncio.Semaphore(2)


class Unavailable(Exception):
    pass


def link(eid):
    return BASE + '/pages/publications/' + eid.split('-')[-1]


def _eid(url):
    parsed = urlparse(urljoin(BASE, url or ''))
    if parsed.hostname not in {'scopus.com', 'www.scopus.com'}:
        return ''
    m = re.search(r'/publications/(?:2-s2\.0-)?(\d+)(?:/|$)', parsed.path)
    if m:
        return '2-s2.0-' + m[1]
    m = re.search(r'(?:^|&)eid=(2-s2\.0-\d+)(?:&|$)', parsed.query)
    return m[1] if m else ''


def _row(eid, title, doi='', origin='scopus'):
    url = link(eid)
    return record('scopus', source_id=eid, title=title, url=url, doi=doi, sources=['scopus'],
                  scopus={'eid': eid, 'url': url, 'origin': origin}, variants=[{'title': title, 'source': 'scopus'}])


_PREVIEWS = {}


def _allowed(url):
    u = urlparse(url)
    return u.scheme == 'https' and u.hostname in {'scopus.com', 'www.scopus.com'} and u.port in (None, 443)


async def stream(socket, token):
    from .wos_verification import same_origin
    if not same_origin(socket):
        return await socket.close(code=4403)
    page = _PREVIEWS.get(token)
    if page is None:
        return await socket.close(code=4404)
    await socket.accept()
    try:
        while _PREVIEWS.get(token) is page and not page.is_closed():
            if _allowed(page.url):
                url = page.url
                frame = await page.screenshot(type='jpeg', quality=65, timeout=2500)
                if url == page.url and _PREVIEWS.get(token) is page:
                    await socket.send_bytes(frame)
            await asyncio.sleep(.5)
    except Exception:
        return
    finally:
        with suppress(Exception):
            await socket.close()


@asynccontextmanager
async def _page(url, preview=None):
    from playwright.async_api import async_playwright
    from .config import chromium_executable

    async with _GATE, async_playwright() as pw:
        executable = Path(pw.chromium.executable_path)
        browser = await pw.chromium.launch(headless=True, executable_path=str(executable) if executable.exists() else chromium_executable() or None)
        token = secrets.token_urlsafe(24)
        try:
            page = await browser.new_page(locale='en-US', viewport={'width':1280, 'height':820})
            page.set_default_timeout(12000)
            if preview:
                _PREVIEWS[token] = page
                await preview(token)
            res = await page.goto(url, wait_until='domcontentloaded', timeout=25000)
            if not _allowed(page.url) or not res:
                raise Unavailable('Scopus kurum oturumu gerekiyor.')
            if res.status >= 400:
                raise Unavailable(f'Scopus erişimi sağlanamadı (HTTP {res.status}).')
            yield page
        finally:
            _PREVIEWS.pop(token, None)
            await browser.close()


_ROWS = r"""() => {
 const rows = {};
 for (const a of document.querySelectorAll('a[href*="/pages/publications/"],a[href*="record/display.uri?eid="]')) {
   if (!a.getClientRects().length || a.closest('aside,nav,footer,[hidden]')) continue;
   const u = new URL(a.href);
   if (!['www.scopus.com','scopus.com'].includes(u.hostname)) continue;
   const id = u.pathname.match(/\/publications\/(\d+)/)?.[1];
   const eid = id ? '2-s2.0-'+id : u.searchParams.get('eid');
   const title = a.innerText.trim().replace(/\s+/g,' ');
   if (/^2-s2\.0-\d+$/.test(eid) && title && !/^\d+$/.test(title) && title.length > (rows[eid]?.length || 0))
     rows[eid] = title;
 }
 return rows;
}"""


async def _webkit(key, timeout):
    async with _GATE:
        proc = await asyncio.create_subprocess_exec(
            sys.executable, '-m', 'app.scopus_webkit', key, cwd=ROOT,
            stdout=asyncio.subprocess.PIPE)
        try:
            output, _ = await asyncio.wait_for(proc.communicate(), timeout)
        finally:
            if proc.returncode is None:
                with suppress(ProcessLookupError):
                    proc.kill()
                await proc.wait()
    if proc.returncode or not output:
        raise Unavailable('Scopus için WebKit başlatılamadı.')
    data = json.loads(output)
    if data.get('error'):
        raise Unavailable(data['error'])
    return data


async def _live(author, preview=None):
    if sys.platform == 'darwin':
        data = await _webkit(author, 95)
        return {eid: _row(eid, title) for eid, title in data['rows'].items()}, data['total']
    async with asyncio.timeout(95), _page(BASE + '/authid/detail.uri?authorId=' + author, preview) as page:
        await page.wait_for_function(r"""() => /Documents\s*\([\d,]+\)/.test(document.body.innerText)""")
        text = await page.locator('body').inner_text()
        if not re.search(r'Scopus ID:\s*' + author + r'\b', text, re.I):
            raise Unavailable('Scopus yazar kimliği doğrulanamadı.')
        total = int(re.search(r'Documents\s*\(([\d,]+)\)', text)[1].replace(',', ''))
        if not total:
            return {}, total
        await page.wait_for_selector('a[href*="/pages/publications/"], a[href*="record/display.uri?eid="]')
        size = page.locator('select:has(option[value="200"])').first
        if await size.count():
            await size.select_option(value='200')
        fresh = {}
        while len(fresh) < total:
            target = min(200 if await size.count() else 10, total - len(fresh))
            handle = await page.wait_for_function('([seen,n]) => {const rows = (' + _ROWS + ')(); return Object.keys(rows).filter(k=>!seen.includes(k)).length >= n && rows;}', arg=[list(fresh), target])
            if not _allowed(page.url):
                raise Unavailable('Scopus oturumu sona erdi.')
            for eid, title in (await handle.json_value()).items():
                fresh[eid] = _row(eid, title)
            if len(fresh) >= total:
                break
            button = page.get_by_role('button', name=re.compile('^Next( page)?$', re.I)).first
            if not await button.count() or not await button.is_enabled():
                break
            await button.click()
        return fresh, total


async def _orcid(orcid):
    rows, authors = {}, set()
    async with httpx.AsyncClient(timeout=7, headers={'Accept': 'application/json'}) as client:
        responses = await asyncio.gather(*(client.get(f'{ORCID_API}/{orcid}/{part}')
                                           for part in ('person', 'works')), return_exceptions=True)
    for response in responses:
        if isinstance(response, Exception) or response.status_code != 200:
            continue
        data = response.json()
        for item in (data.get('external-identifiers') or {}).get('external-identifier') or []:
            name = str(item.get('external-id-type') or '').lower()
            value = str(item.get('external-id-value') or '')
            if 'scopus' in name and re.fullmatch(r'\d{6,15}', value):
                authors.add(value)
        for group in data.get('group') or []:
            for work in group.get('work-summary') or []:
                ids = (work.get('external-ids') or {}).get('external-id') or []
                eid = _eid((work.get('url') or {}).get('value'))
                doi = ''
                for ident in ids:
                    if ident.get('external-id-relationship') not in (None, 'self'):
                        continue
                    value = str(ident.get('external-id-value') or '')
                    if ident.get('external-id-type') == 'doi':
                        doi = value
                    if EID.fullmatch(value):
                        eid = value
                    eid = eid or _eid((ident.get('external-id-url') or {}).get('value'))
                title = ((work.get('title') or {}).get('title') or {}).get('value')
                if eid and title:
                    rows[eid] = _row(eid, title, doi, 'orcid')
    return (next(iter(authors)) if len(authors) == 1 else ''), rows


_AUTHOR_LINKS = """() => {
 const results = {};
 for (const a of document.querySelectorAll('a[href*="authorId="],a[href*="/authors/"]')) {
   const url = new URL(a.href);
   if(url.hostname !== 'www.scopus.com') continue;
   const id = url.searchParams.get('authorId') || url.pathname.split('/authors/')[1];
   const name = a.innerText.trim();
   if (/^[0-9]{6,15}$/.test(id) && name)
     results[id] = [name, a.closest('tr,[role="row"]')?.innerText || ''];
 }
 return Object.keys(results).length ? JSON.stringify(results) :
   /No authors matched|\\b0 author results\\b/i.test(document.body.innerText) ? '{}' : '';
}"""


def _lookup_url(key):
    _, first, last = key.split(':')
    if not all(re.fullmatch('[a-z]{1,80}', part) for part in (first, last)):
        raise Unavailable('Scopus araması için ad ve soyad gerekiyor.')
    return BASE + '/results/authorNamesList.uri?name=name&st1=' + last + '&st2=' + first + '&origin=searchauthorlookup'


async def _discover(profile, papers, preview):
    names = fold(profile.get('name') or profile.get('query_name') or '').split()
    if len(names) < 2:
        raise Unavailable('Scopus araması için ad ve soyad gerekiyor.')
    first, last = names[0], names[-1]
    key = f'lookup:{first}:{last}'
    url = _lookup_url(key)
    if sys.platform == 'darwin':
        candidates = await _webkit(key, 25)
    else:
        async with _page(url, preview) as page:
            handle = await page.wait_for_function(_AUTHOR_LINKS)
            candidates = json.loads(await handle.json_value())
    known = {fold(p.get('title') or '') for p in papers}
    known = {t for t in known if len(t) >= 20}
    ignored = {'university','universitesi','technical','teknik','of','the','istanbul','ankara'}
    org = set(fold(profile.get('institution') or '').split()) - ignored
    choices = []
    for aid, (name, row) in candidates.items():
        if not {first,last}.issubset(fold(name).split()):
            continue
        same_org = bool(org and org.issubset(fold(row).split()))
        choices.append((aid, same_org))
    if not choices:
        raise Unavailable('Scopus yazar aramasında eşleşen ad ve soyad bulunamadı.')
    if len(choices) > 4:
        raise Unavailable('Scopus’ta aynı adla birden fazla yazar bulundu. Kimlik doğrulanamadı.')
    matches = []
    for aid, same_org in choices:
        rows, total = await _live(aid, preview)
        overlap = len(known & {fold(r['title']) for r in rows.values()})
        if overlap >= 2 or (same_org and overlap >= 1):
            matches.append((aid, (rows, total)))
    if len(matches) != 1:
        raise Unavailable('Scopus yazarı kurum ve yayın başlıklarıyla doğrulanamadı.')
    return matches[0]


async def titles(profile, preview=None, *, refresh=False, papers=()):
    yok, links = profile.get('yok') or {}, profile.get('links') or {}
    author = str(yok.get('scopus_id') or profile.get('scopus_id') or '').strip()
    if not re.fullmatch(r'\d{6,15}', author):
        match = re.search(r'(?:authorId=|/authors/)(\d{6,15})\b', str(links.get('scopus') or ''), re.I)
        author = match[1] if match else ''
    orcid = re.search(r'\b\d{4}-\d{4}-\d{4}-\d{3}[Xx0-9]\b', str(profile.get('orcid') or
                      links.get('orcid') or yok.get('orcid') or ''))
    indirect = {}
    if not author and orcid:
        try:
            author, indirect = await _orcid(orcid[0])
        except (ValueError, TypeError, AttributeError, httpx.HTTPError):
            pass
    discovered = None
    if not author:
        try:
            author, discovered = await _discover(profile, papers, preview)
        except Exception as exc:
            warning = str(exc) if isinstance(exc, Unavailable) else 'Scopus yazar araması tamamlanamadı.'
            if indirect:
                warning += f' ORCID üzerinden {len(indirect)} Scopus kaydı bulundu.'
            return list(indirect.values()), warning
        profile['scopus_id'] = author
        profile['links'] = {**links, 'scopus': BASE + '/authid/detail.uri?authorId=' + author}
    path = CACHE / f'{author}.json'
    found = {}
    try:
        for row in json.loads(path.read_text()):
            eid = row.get('source_id') or ''
            if EID.fullmatch(eid) and row.get('title') and (row.get('scopus') or {}).get('origin') != 'orcid':
                found[eid] = _row(eid, row['title'], row.get('doi'), 'cache')
        if not refresh and found and 0 <= time.time() - path.stat().st_mtime < 86400:
            return list(found.values()), ''
    except (OSError, ValueError, AttributeError, TypeError):
        pass
    try:
        fresh, total = discovered or await _live(author, preview)
        if len(fresh) != total:
            found.update(fresh)
            return list(found.values()), 'Scopus listesinin tamamı doğrulanamadı.'
        found = fresh
        try:
            CACHE.mkdir(parents=True, exist_ok=True)
            tmp = path.with_suffix('.tmp')
            tmp.write_text(json.dumps(list(found.values()), ensure_ascii=False))
            tmp.replace(path)
        except OSError:
            pass
        warning = ''
    except Unavailable as exc:
        warning = str(exc)
    except Exception as exc:
        warning = f'Scopus yayın listesi okunamadı ({type(exc).__name__}).'
    if warning and not found and orcid:
        try:
            other, indirect = await _orcid(orcid[0])
            if indirect and (not other or other == author):
                return list(indirect.values()), warning + f' ORCID üzerinden {len(indirect)} Scopus kaydı bulundu.'
        except (ValueError, TypeError, AttributeError, httpx.HTTPError):
            pass
    if warning and found:
        warning += f' Önbellekteki {len(found)} kayıt korundu.'
    return list(found.values()), warning


async def detail(eid, preview=None):
    if not EID.fullmatch(eid):
        raise Unavailable('Scopus kayıt kimliği geçersiz.')
    if sys.platform == 'darwin':
        data = await _webkit(eid, 28)
        return _parse_detail(Selector(data['html']), eid)
    async with _page(link(eid), preview) as page:
        await page.wait_for_selector('[data-testid="publication-titles"], main h1')
        with suppress(TimeoutError):
            async with asyncio.timeout(4):
                await page.wait_for_selector('[data-testid="document-details-abstract"] p')
                await page.wait_for_function(r"""() => /[0-9]/.test(document.querySelector('[data-testid="count-label-and-value"]')?.innerText || '')""")
        sel, url = Selector(await page.content()), page.url
    if not _allowed(url) or _eid(url) != eid:
        raise Unavailable('Scopus kayıt kimliği eşleşmedi.')
    return _parse_detail(sel, eid)


def _parse_detail(sel, eid):
    def meta(name):
        return [clean(n.attrib['content']) for n in sel.css(f'meta[name="citation_{name}"][content]')]
    def value(name, selector):
        values = meta(name)
        nodes = sel.css(selector)
        return values[0] if values else clean(nodes[0].get_all_text(separator=' ')) if nodes else ''
    data = dict(abstract=value('abstract','[data-testid="document-details-abstract"] p'),
                journal=value('journal_title','[data-testid="publication-information-bar"] a'),
                date=value('publication_date','[data-testid="publication-year"]'),
                authors=meta('author'), doi=value('doi','[data-testid="publication-doi"]'),
                citations=value('citation_count','[data-testid="unclickable-count"]'))
    data['doi'] = re.sub(r'^(?:doi:\s*|https?://doi\.org/)', '', data['doi'], flags=re.I)
    if not data['authors']:
        data['authors'] = [clean(n.get_all_text(separator=' ')) for n in sel.css('[data-testid="authorItem-button"]')]
    if not any(data.values()):
        raise Unavailable('Scopus yayın ayrıntısı okunamadı.')
    return {**data, 'url': link(eid)}
