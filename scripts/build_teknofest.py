"""TEKNOFEST finalist takım veri setini üretir: data/teknofest.json.gz (yayın: scripts/publish_data.py --teknofest).

    python scripts/build_teknofest.py            # diskteki takım sayfalarından (data/teknofest/) veri setini yazar
    python scripts/build_teknofest.py --crawl    # önce eksik takım sayfalarını teknofest.org'dan okur, sonra yazar

Veri setine lise, ortaokul ve ilkokul takımları girmez; geri kalan her takım (üniversite, enstitü, şirket, bağımsız)
girer. Her kayıt: takım adı, yarışma, yıl, sonuç (derece ya da finalist), kurum, üyeler, takım metni, kaynak adresi.
"""
from __future__ import annotations

import asyncio
import gzip
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import teknofest  # noqa: E402
from app.text import fold  # noqa: E402


_K12 = re.compile(r"\b(lise|lisesi|ortaokul|ortaokulu|ilkokul|ilkokulu|ilkogretim|kolej|koleji|bilsem|bilim ve sanat|anaokulu|imam hatip|mtal|okullari)\b")


def _keep(saved: dict) -> bool:
    """Lise, ortaokul ve ilkokul takımları veri setine girmez (üyeleri reşit olmayan öğrenciler). Kurumu yazılmamış ya da
    üniversite, enstitü, şirket, bağımsız takım olanların hepsi girer."""
    return not _K12.search(fold(saved.get("school") or ""))


async def crawl() -> None:
    """Önce eksik sayfalar (düz metin); sonra üniversite takımlarının sayfaları yapılı olarak (kurum, üyeler, metin)."""
    rows = (teknofest._load("index") or {}).get("rows") or []
    for _ in range(200):
        r = await teknofest.crawl(refresh=not rows or "comp_id" not in rows[0])
        print(f"takım {r['teams']} · kalan {r['pending']}", flush=True)
        if not r["pending"]:
            break
    print("derece kaydı:", await teknofest.crawl_ranks(), flush=True)


def build() -> Path:
    rows = (teknofest._load("index") or {}).get("rows") or []
    ranks = (teknofest._load("ranks") or {}).get("ranks") or {}
    out = []
    for row in rows:
        saved = teknofest._load(f"team-{row['id']}") or {}
        if "members" not in saved or not _keep(saved):
            continue
        out.append({**row, "school": saved["school"], "members": saved["members"], "about": saved["about"][:2500],
                    "advisor": teknofest.advisor_note(saved["about"]),
                    "result": ranks.get(f"{row.get('comp_id', '')}|{row['year']}|{fold(row['team'])}", "")})
    target = ROOT / "data" / "teknofest.json.gz"
    payload = json.dumps({"built": time.strftime("%Y-%m-%d"), "source": teknofest.INDEX, "teams": out}, ensure_ascii=False).encode("utf-8")
    with target.open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", compresslevel=9, mtime=0) as handle:
        handle.write(payload)
    print(f"{len(out)} / {len(rows)} takım → {target} ({target.stat().st_size // 1024} KB)")
    return target


if __name__ == "__main__":
    if "--crawl" in sys.argv:
        asyncio.run(crawl())
    build()
