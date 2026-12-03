"""TEKNOFEST finalist takımları (teknofest.org): üniversite ve kişi adıyla eşleşen takımlar.

Kaynak: finalist takımlar dizini (HTML tablo: yarışma, takım, yıl) ve her takımın kendi sayfası (kurum serbest metin,
üye adları, açıklama). Sayfada danışman alanı yoktur; kişi eşleşmesi yalnız adın sayfada birebir geçmesiyle yapılır.
Uygulama siteye istek atmaz: hazır veri setini (teknofest.json.gz, akademik-iz-data yayınında) okur. Veri seti
scripts/build_teknofest.py ile üretilir; crawl() yalnız o betik içindir.
"""
from __future__ import annotations

import asyncio
import json
import re
import time

import httpx
from lxml import html as html_tree

from .config import KEEP, ROOT, USER_AGENT
from .text import clean, fold

BASE = "https://www.teknofest.org"
INDEX = BASE + "/tr/competitions/competition_report/"
CACHE = ROOT / "data" / "teknofest"
INDEX_TTL = KEEP  
BUDGET = 100  # sn: ilk okumada tüm takım sayfaları bu sürede bitmezse kalanı sonraki istekte okunur


def _load(name: str):
    try:
        return json.loads((CACHE / f"{name}.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _save(name: str, value) -> None:
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / f"{name}.json").write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")


def _rows(page: str) -> list[dict]:
    out = []
    for tr in html_tree.fromstring(page).xpath("//tr[.//a[contains(@href, 'finalist-takimlar/')]]"):
        team = tr.xpath(".//a[contains(@href, 'finalist-takimlar/')]")[0]
        comp = tr.xpath(".//a[contains(@href, '/competitions/competition/')]")
        number = re.search(r"finalist-takimlar/(\d+)", team.get("href") or "")
        year = re.search(r"\b20\d{2}\b", tr.text_content())
        comp_id = re.search(r"/competition/(\d+)", comp[0].get("href") or "") if comp else None
        if number:
            out.append({"id": number.group(1), "comp_id": comp_id.group(1) if comp_id else "", "team": clean(team.text_content()), "competition": clean(comp[0].text_content()) if comp else "",
                        "year": year.group(0) if year else "", "url": f"{BASE}/tr/yarismalar/finalist-takimlar/{number.group(1)}"})
    return out


async def _index(client, refresh: bool) -> list[dict]:
    """Tüm sezonların (2021 → bugün, KKTC dahil) finalist takımları. Dizin sezonsuz açılınca yalnız son yılı verir;
    sezon kimlikleri sayfadaki süzgeçten okunur ve her sezon sayfa sayfa gezilir."""
    saved = None if refresh else _load("index")
    if saved and saved.get("v") == 3 and time.time() - saved.get("ts", 0) < INDEX_TTL:
        return saved["rows"]
    first = await client.get(INDEX)
    seasons = re.findall(r'name="season"\s+value="(\d+)">\s*([^<\s][^<]*?)\s*<', first.text) or [("", "")]
    rows, seen = [], set()
    for season, label in seasons:
        for page in range(1, 301):
            r = await client.get(INDEX, params={"season": season, "page": page} if season else {"page": page})
            fresh = [x for x in (_rows(r.text) if r.status_code == 200 else []) if x["id"] not in seen]
            if not fresh:
                break
            for x in fresh:
                x["year"] = x["year"] or label
            seen.update(x["id"] for x in fresh)
            rows.extend(fresh)
    if rows:
        _save("index", {"v": 3, "ts": time.time(), "rows": rows})
    return rows or (saved or {}).get("rows", [])


def _parse(page: str) -> dict:
    """Takım sayfası: kurum (p.school), üyeler (.report-team p) ve "Takım Hakkında" metni (.team-info-content)."""
    tree = html_tree.fromstring(page)
    school = clean(" ".join(x.text_content() for x in tree.xpath("//p[contains(@class, 'school')]")))
    members = [m for m in (clean(x.text_content()) for x in tree.xpath("//div[contains(@class, 'report-team')]//p")) if m]
    about = "\n".join(line for line in (clean(x) for node in tree.xpath("//div[contains(@class, 'team-info-content')]")
                                         for x in node.text_content().split("\n")) if line)
    return {"school": school[:200], "members": members[:60], "about": about[:4000]}


async def _team(client, row: dict, gate) -> dict:
    saved = _load(f"team-{row['id']}")
    if saved and "members" in saved:
        return saved
    async with gate:
        r = await client.get(row["url"])
    if r.status_code != 200:
        return {}
    data = {**_parse(r.text), "ts": time.time()}
    _save(f"team-{row['id']}", data)
    return data


async def crawl(refresh: bool = False, only: set[str] | None = None) -> dict:
    """Dizini ve eksik takım sayfalarını teknofest.org'dan okur (veri setini üreten betik çağırır; uygulama çağırmaz).
    only: yalnız bu kimlikteki takımlar (ör. üniversite takımları) okunur."""
    async with httpx.AsyncClient(timeout=20, follow_redirects=True, headers={"User-Agent": USER_AGENT, "Accept-Language": "tr"}) as client:
        rows = [r for r in await _index(client, refresh) if only is None or r["id"] in only]
        gate = asyncio.Semaphore(4)
        tasks = [asyncio.create_task(_team(client, row, gate)) for row in rows]
        if tasks:
            await asyncio.wait(tasks, timeout=BUDGET)
        pending = sum(1 for t in tasks if not t.done())
        for t in tasks:
            t.cancel()
    return {"teams": len(rows), "pending": pending}


async def crawl_ranks() -> int:
    """Yarışma sayfalarındaki "Derece Listesi" tabloları: {yarışma kimliği|yıl|takım adı: derece}. data/teknofest/ranks.json'a yazar.
    Site yalnız finalistleri ve dereceye girenleri yayımlar; yarı final ya da çeyrek final listesi yoktur."""
    rows = (_load("index") or {}).get("rows") or []
    found: dict[str, str] = {}
    async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers={"User-Agent": USER_AGENT, "Accept-Language": "tr"}) as client:
        for comp_id in sorted({r.get("comp_id") or "" for r in rows} - {""}):
            try:
                r = await client.get(f"{BASE}/tr/competitions/competition/{comp_id}")
            except httpx.HTTPError:
                continue
            if r.status_code != 200:
                continue
            tree = html_tree.fromstring(r.text)
            for table in tree.xpath("//table[.//th[contains(., 'Derece')]]"):
                heading = clean(" ".join(x.text_content() for x in table.xpath("preceding-sibling::h4[1]")))
                year = re.search(r"\b20\d{2}\b", heading)
                for tr in table.xpath(".//tbody/tr"):
                    cells = [clean(td.text_content()) for td in tr.xpath("./td")]
                    if len(cells) >= 2 and cells[0] and cells[1] and year:
                        found[f"{comp_id}|{year.group(0)}|{fold(cells[1])}"] = cells[0][:80]
    _save("ranks", {"ts": time.time(), "ranks": found})
    return len(found)


_DATA: dict = {"teams": None, "built": ""}
_ADVISOR = re.compile(r"[^.!?\n]*\bdanışman[^.!?\n]*[.!?]?", re.I)


def advisor_note(about: str) -> str:
    """Takım metninde danışmandan söz eden cümle (sayfada ayrı bir danışman alanı yoktur); yoksa boş."""
    hit = _ADVISOR.search(about or "")
    return clean(hit.group(0))[:300] if hit else ""


def _dataset() -> list[dict]:
    """Hazır veri seti (teknofest.json.gz): yayımlanan kopya (akademik-iz-data), yoksa yerel data/ altındaki.
    Uygulama teknofest.org'a istek atmaz; veri seti scripts/build_teknofest.py ile üretilip yayımlanır."""
    if _DATA["teams"] is None:
        import gzip
        from . import remote_data
        teams, built = [], ""
        try:
            path = remote_data.path("teknofest.json.gz")
            if path:
                with gzip.open(path, "rt", encoding="utf-8") as handle:
                    data = json.load(handle)
                teams, built = data.get("teams") or [], data.get("built") or ""
        except (OSError, ValueError):
            teams = []
        for team in teams:
            team["m"] = [fold(x) for x in team.get("members") or []]
            team["folded"] = fold(" ".join([team.get("school") or "", *(team.get("members") or []), team.get("about") or "", team.get("text") or ""]))
        _DATA.update(teams=teams, built=built)
    return _DATA["teams"]


def _uni_tokens(text: str) -> set[str]:
    stop = {"universitesi", "university", "universite", "teknik", "teknoloji", "of", "and", "ve", "the", "vakif"}
    return {w for w in re.findall(r"[a-z0-9]+", fold(text)) if len(w) > 2 and w not in stop}


async def search(uni: str = "", person: str = "", institution: str = "") -> dict:
    """Üniversite ya da kişi adının geçtiği finalist takımlar: kurum, üyeler, takım metni ve (metinde geçiyorsa) danışman cümlesi.

    Kişi araması: ad tam sözcük olarak (ör. "Ahmet Özdil", "Ahmet Özdilek"i tutmaz) takım listesinde ya da danışman
    cümlesinde geçmeli; metnin herhangi bir yerinde geçmesi yetmez. Kişinin kurumu verildiyse takımın okulu o kurum
    olmalı (aynı adlı başka kişilerin takımları gelmesin)."""
    want = fold(uni or person)
    if len(want) < 5 or (person and len(want.split()) < 2):
        raise ValueError("Arama için üniversite adı ya da ad soyad gerekli.")
    teams = await asyncio.to_thread(_dataset)
    word = re.compile(r"(?<![a-z0-9])" + re.escape(want) + r"(?![a-z0-9])")
    mine = _uni_tokens(institution) if person else set()
    items = []
    for team in teams:
        if not word.search(team["folded"]):
            continue
        school = fold(team.get("school") or "")
        if uni and school and want not in school:
            continue
        about = team.get("about") or team.get("text") or ""
        advisor = team.get("advisor") or advisor_note(about)
        role = ""
        if person:
            if any(word.search(m) for m in team["m"]):
                role = "Takım listesinde"
            elif word.search(fold(advisor)):
                role = "Danışman"
            else:
                continue  # yalnız takım metninin bir yerinde geçiyor: çoğu kez başka biri
            if mine and school and not (mine & _uni_tokens(school)):
                continue  # başka üniversitenin takımı: büyük olasılıkla aynı adlı başka kişi
        item = {k: team.get(k, "") for k in ("id", "team", "competition", "year", "url", "school")}
        item["result"] = team.get("result") or "Finalist"
        item |= {"members": team.get("members") or [], "about": about, "advisor": advisor, "fetched": _DATA["built"]}
        if person:
            item["role"] = role
        items.append(item)
    items.sort(key=lambda x: (x["year"], x["competition"]), reverse=True)
    return {"items": items, "teams": len(teams), "built": _DATA["built"], "source": INDEX}
