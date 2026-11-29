"""Modülü olan kurumların veri setini üretir: data/unis/<uid>/{catalog, section-fees, section-erasmus, section-work_travel,
section-clubs}.json. Her kayıt canlı okunur (önbellek atlanır); sonra scripts/publish_data.py --unis ile yayımlanır.

Kullanım: python scripts/build_unis.py [alan-adı ...]   (verilmezse catalogs/pages.py'deki bütün kurumlar)
"""
from __future__ import annotations

import asyncio
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
logging.disable(logging.CRITICAL)

from app import career, known_sections, org_assets, uni_dataset  # noqa: E402
from app.catalogs import pages  # noqa: E402


# alan adı → YÖK kimliği (uygulamadaki /universite/<kimlik> adresiyle aynı)
UIDS = {"boun.edu.tr": "bogazici-universitesi", "itu.edu.tr": "istanbul-teknik-universitesi", "metu.edu.tr": "orta-dogu-teknik-universitesi",
        "bilkent.edu.tr": "ihsan-dogramaci-bilkent-universitesi", "hacettepe.edu.tr": "hacettepe-universitesi", "ankara.edu.tr": "ankara-universitesi",
        "ege.edu.tr": "ege-universitesi", "deu.edu.tr": "dokuz-eylul-universitesi", "marmara.edu.tr": "marmara-universitesi",
        "ktu.edu.tr": "karadeniz-teknik-universitesi", "etu.edu.tr": "tobb-ekonomi-ve-teknoloji-universitesi", "sabanciuniv.edu": "sabanci-universitesi",
        "gtu.edu.tr": "gebze-teknik-universitesi", "gsu.edu.tr": "galatasaray-universitesi", "tedu.edu.tr": "ted-universitesi",
        "ku.edu.tr": "koc-universitesi", "fbu.edu.tr": "fenerbahce-universitesi", "ostimteknik.edu.tr": "ostim-teknik-universitesi",
        "baskent.edu.tr": "baskent-universitesi", "ankarabilim.edu.tr": "ankara-bilim-universitesi"}
HOME = {"boun.edu.tr": "https://bogazici.edu.tr/"}


async def build(domain: str, uid: str, home: str) -> str:
    cat = await career.catalog(uid, refresh=True)
    uni_dataset.write(uid, "catalog", cat)
    line = [f"{len(cat['programs'])} program ({sum(p['duzey'] == 'bilinmiyor' for p in cat['programs'])} türü belirsiz)"]
    for section in known_sections.SECTIONS:
        try:
            out = await known_sections.collect(uid, section, home, refresh=True)
        except Exception as exc:  # noqa: BLE001
            line.append(f"{section}=HATA {type(exc).__name__}")
            continue
        if out:
            uni_dataset.write(uid, f"section-{section}", out)
            line.append(f"{section}={len(out['groups'][section]['items'])}")
        else:
            line.append(f"{section}=sayfa yok")
    return f"{domain} ({uid}): " + ", ".join(line)


async def main(wanted: list[str]) -> None:
    found = {d: (uid, HOME.get(d, f"https://www.{d}/")) for d, uid in UIDS.items()}
    homes = {uid: home for uid, home in found.values()}

    async def home_of(uid: str) -> str:
        return homes.get(uid, "")
    org_assets.university_home = home_of  # kurum adresi tablodan (ağda arama yok)
    gate = asyncio.Semaphore(4)

    async def one(domain):
        if domain not in found:
            return f"{domain}: kimliği bilinmiyor (UIDS)"
        async with gate:
            try:
                return await asyncio.wait_for(build(domain, *found[domain]), 900)
            except Exception as exc:  # noqa: BLE001
                return f"{domain}: HATA {type(exc).__name__} {exc}"
    for line in await asyncio.gather(*(one(d) for d in wanted or list(pages.PAGES))):
        print(line, flush=True)


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:]))
