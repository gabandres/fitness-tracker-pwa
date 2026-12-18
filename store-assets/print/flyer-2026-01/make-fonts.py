"""Static instances of the variable Geist fonts (OFL, fonts/OFL.txt).

    python -I make-fonts.py        (needs: fonttools, brotli)

Chromium embeds a *variable* font in a PDF as Type 3 glyph procedures, which
many print-shop preflights flag. Static instances embed as ordinary TrueType
subsets. The weights are the ones flyer.css uses; add one there, add it here.
"""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = Path(__file__).resolve().parent / "fonts"
JOBS = {"geist-v5-latin.woff2": ("Geist", [420, 560, 620, 680])}
for src, (stem, weights) in JOBS.items():
    for w in weights:
        f = instantiateVariableFont(TTFont(HERE / src), {"wght": w})
        name = f["name"]
        ps = f"{stem}-W{w}"
        for rec in list(name.names):
            if rec.nameID in (4, 6):
                name.setName(ps if rec.nameID == 6 else f"{stem} W{w}", rec.nameID, rec.platformID, rec.platEncID, rec.langID)
        f.flavor = None
        f.save(HERE / f"{ps}.ttf")
        print("wrote", f"{ps}.ttf")
