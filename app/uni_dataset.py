"""Üniversite veri seti: kurum başına hazır kayıtlar (lisansüstü kataloğu, öğrenci başlıkları).

Yayın yeri: akademik-iz-data deposundaki unis/<uid>/<ad>.json (remote_data ile indirilir, özetle doğrulanır);
yayında yoksa data/unis/<uid>/<ad>.json yerel kopyası. Modülü olan 20 kurumun kayıtlarını scripts/build_unis.py üretir,
scripts/publish_data.py --unis yayımlar; diğer kurumlar aynı yola dosya konarak eklenir.

Okuma sırası her yerde aynı: yerel kayıt → veri seti → canlı tarama. Kayıtlar kendiliğinden eskimez; "Yeniden tara"
veri setini atlar ve canlı okur.
"""
from __future__ import annotations

import asyncio
import json

from . import remote_data
from .config import ROOT

LOCAL = ROOT / "data" / "unis"


def rel(uid: str, name: str) -> str:
    return f"unis/{uid}/{name}.json"


async def load(uid: str, name: str):
    """Veri setindeki kayıt ya da None (ağ isteği iş parçacığında yapılır)."""
    def read():
        path = remote_data.path(rel(uid, name))
        return json.loads(path.read_text(encoding="utf-8")) if path else None
    try:
        return await asyncio.to_thread(read)
    except (OSError, ValueError):
        return None


def write(uid: str, name: str, data) -> None:
    path = LOCAL / uid / f"{name}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
