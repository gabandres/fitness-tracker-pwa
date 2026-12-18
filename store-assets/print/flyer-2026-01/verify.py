"""Post-process and check every rendered flyer file.

    python -I verify.py <out dir>      (needs: pymupdf, zxing-cpp, pillow)

1. Print PDFs get a TrimBox (8.5 x 11 in) and a BleedBox (+0.125 in), which
   Chromium cannot write, so a print shop's preflight sees the real trim.
2. Every PDF and PNG is rasterised and the QR decoded with ZXing; the decoded
   text must equal copy.json's url exactly. The PDFs are also decoded at a
   small "across the room" size.
3. Fonts must be embedded; raster images must be >= 300 dpi effective.
Writes out/verify-report.txt and exits non-zero on any failure.
"""
import json
import sys
from pathlib import Path

import fitz  # pymupdf
import zxingcpp
from PIL import Image

OUT = Path(sys.argv[1])
HERE = Path(__file__).resolve().parent
COPY = {k: v for k, v in json.loads((HERE / "copy.json").read_text(encoding="utf8")).items() if not k.startswith("_")}
SLUG, BLEED, PT = 0.5, 0.125, 72
report, failed = [], False


def check(ok, msg):
    global failed
    report.append(("PASS " if ok else "FAIL ") + msg)
    failed |= not ok


def decode(img):
    res = zxingcpp.read_barcodes(img, formats=zxingcpp.BarcodeFormat.QRCode)
    return [r.text for r in res]


def pdf_fonts(doc):
    """(base name, subtype, embedded) for every font object in the file;
    Chromium puts page content in form XObjects, which page.get_fonts misses."""
    out = []
    for x in range(1, doc.xref_length()):
        if doc.xref_get_key(x, "Type") != ("name", "/Font"):
            continue
        sub = doc.xref_get_key(x, "Subtype")[1]
        if sub == "/Type0":
            continue  # its descendant CIDFont is listed on its own
        name = doc.xref_get_key(x, "BaseFont")[1].lstrip("/").split("+")[-1]
        desc = doc.xref_get_key(x, "FontDescriptor")
        emb = sub == "/Type3"
        if desc[0] == "xref":
            d = int(desc[1].split()[0])
            emb = any(doc.xref_get_key(d, k)[0] == "xref" for k in ("FontFile", "FontFile2", "FontFile3"))
        out.append((name, sub, emb))
    return out


def pix_to_pil(pix):
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


for lang, c in COPY.items():
    url = c["url"]
    for kind in ("letter-print-bleed", "letter-office"):
        p = OUT / f"ignia-flyer-{lang}-{kind}.pdf"
        doc = fitz.open(p)
        page = doc[0]
        check(len(doc) == 1, f"{p.name}: 1 page")
        if kind == "letter-print-bleed":
            r = page.mediabox
            trim = fitz.Rect(SLUG * PT, SLUG * PT, (SLUG + 8.5) * PT, (SLUG + 11) * PT)
            bleed = fitz.Rect(trim.x0 - BLEED * PT, trim.y0 - BLEED * PT, trim.x1 + BLEED * PT, trim.y1 + BLEED * PT)
            page.set_bleedbox(bleed)
            page.set_trimbox(trim)
            check(abs(r.width - 9.5 * PT) < 1 and abs(r.height - 12 * PT) < 1, f"{p.name}: media 9.5x12 in (trim 8.5x11 + bleed + slug)")
        else:
            check(abs(page.rect.width - 8.5 * PT) < 1 and abs(page.rect.height - 11 * PT) < 1, f"{p.name}: page 8.5x11 in")
        fonts = pdf_fonts(doc)
        check(bool(fonts) and all(t != "/Type3" and emb for _, t, emb in fonts),
              f"{p.name}: fonts embedded, none Type 3 ({', '.join(sorted({f'{n} {t[1:]}' for n, t, _ in fonts}))})")
        for info in page.get_image_info(xrefs=True):
            bb = fitz.Rect(info["bbox"])
            if not info.get("xref") or bb.is_empty:
                continue  # xref 0 = a vector shading (CSS gradient), not a raster
            dx, dy = info["width"] / (bb.width / PT), info["height"] / (bb.height / PT)
            dpi = min(dx, dy)
            check(dpi >= 300, f"{p.name}: image {info['width']}x{info['height']} at {dpi:.0f} dpi effective")
            check(abs(dx - dy) / dpi < 0.01, f"{p.name}: image not stretched (x {dx:.0f} / y {dy:.0f} dpi)")
        for dpi in (300, 72):
            got = decode(pix_to_pil(page.get_pixmap(dpi=dpi)))
            check(got == [url], f"{p.name} @ {dpi} dpi: decoded {got!r}")
        if kind == "letter-print-bleed":
            tmp = p.with_suffix(".tmp.pdf")
            doc.save(tmp, garbage=3, deflate=True)
            doc.close()
            tmp.replace(p)
        else:
            doc.close()
    png = OUT / f"ignia-flyer-{lang}-preview.png"
    im = Image.open(png).convert("RGB")
    check(1550 <= im.height <= 1650, f"{png.name}: {im.width}x{im.height}")
    check(decode(im) == [url], f"{png.name}: decoded {decode(im)!r}")
    small = im.resize((round(im.width * 300 / im.height), 300), Image.LANCZOS)
    report.append(f"INFO {png.name}: downscaled to 300 px tall (across the room) still decodes -> {decode(small) == [url]}")

text = "\n".join(report) + "\n"
(OUT / "verify-report.txt").write_text(text, encoding="utf8")
print(text)
sys.exit(1 if failed else 0)
