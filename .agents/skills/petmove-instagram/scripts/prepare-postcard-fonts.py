"""Prepare local static typefaces for the A2 layout. No case data is used."""
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parents[4]
source = root / "apps/admin/public/fonts/PretendardVariable.woff2"
directory = root / "work/naver-inquiries/instagram/.renderer/fonts"
directory.mkdir(parents=True, exist_ok=True)
variable = TTFont(source)
for weight in (500, 700):
    instance = instantiateVariableFont(variable, {"wght": weight})
    instance.flavor = None
    instance.save(directory / f"Pretendard-{weight}.ttf")
print("Pretendard 500, 700 ready")
