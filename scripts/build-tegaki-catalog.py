"""Build fallback shape templates from Japanese Noto glyphs, not stroke-order models.

Run from the Site or GitHub root. Requires NumPy, Pillow and FontTools. Optional font paths
override the Debian Noto CJK Regular files (JP glyphs, face 0 of the TTC).
"""
import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont

def skeleton(mask):
    mask = np.pad(mask.astype(np.uint8), 1)
    while True:
        updated = False
        for phase in (0, 1):
            a,b,c,d,e,f,g,h = (
                mask[:-2,1:-1], mask[:-2,2:], mask[1:-1,2:], mask[2:,2:],
                mask[2:,1:-1], mask[2:,:-2], mask[1:-1,:-2], mask[:-2,:-2]
            )
            chain = (a,b,c,d,e,f,g,h,a)
            turns = sum((q==0)&(r==1) for q,r in zip(chain,chain[1:]))
            count = a+b+c+d+e+f+g+h
            edges = ((a*c*e==0)&(c*e*g==0)) if phase==0 else ((a*c*g==0)&(a*e*g==0))
            center = mask[1:-1,1:-1]
            kill = (center==1)&(count>=2)&(count<=6)&(turns==1)&edges
            if kill.any():
                center[kill] = 0
                updated = True
        if not updated:
            return mask[1:-1,1:-1]

def make_cells(sign, font):
    x1,y1,x2,y2 = font.getbbox(sign)
    img = Image.new("L", (x2-x1+8,y2-y1+8))
    ImageDraw.Draw(img).text((4-x1,4-y1),sign,font=font,fill=255)
    ys,xs = np.nonzero(skeleton(np.asarray(img)>=110))
    if not len(xs):
        raise ValueError(f"No shape: {sign!r}")
    dx,dy = np.ptp(xs),np.ptp(ys)
    if not max(dx,dy):
        return chr(7+7*16+256)
    r = 13 / max(dx,dy)
    px=np.floor((xs-(int(xs.min())+int(xs.max()))/2)*r+8).astype(int)
    py=np.floor((ys-(int(ys.min())+int(ys.max()))/2)*r+8).astype(int)
    return "".join(chr(256+int(c)) for c in np.unique(px+16*py))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--client",type=Path,default=Path("dist/client"))
    parser.add_argument("--server",type=Path,default=Path("dist/server"))
    parser.add_argument("--sans",default="/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc")
    parser.add_argument("--serif",default="/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc")
    args=parser.parse_args()
    catalog=json.loads((args.client/"kanji-data/catalog.json").read_text())
    primary=json.loads((args.server/"tegaki-templates.mjs").read_text().split("export const templates=",1)[1].strip().removesuffix(";"))
    known={row[0] for row in primary}
    paths=(args.sans,args.serif)
    signs=set("".join(catalog.values()))-known
    for path in paths:
        with TTFont(path,fontNumber=0) as font:
            cmap=font.getBestCmap()
            missing=sorted(sign for sign in signs if ord(sign) not in cmap)
        if missing:
            raise ValueError(f"{path}: {len(missing)} missing characters; e.g. {''.join(missing[:20])}")
    fonts=[ImageFont.truetype(path,64,index=0) for path in paths]
    # Generate a separate bank only where a Japanese KanjiVG stroke model is absent.
    rows=[]
    for key, signs in catalog.items():
        for sign in signs:
            if sign not in known:
                cells=list(dict.fromkeys(make_cells(sign,font) for font in fonts))
                rows.extend([sign,int(key),shape,1] for shape in cells)
    assert len({row[0] for row in rows})==len(set("".join(catalog.values()))-known)
    (args.server/"tegaki-catalog-templates.mjs").write_text(
         "// Generated shape samples, not Japanese stroke-order data.\n"
         "// Rendered from Noto Sans/Serif CJK JP (SIL OFL 1.1); see docs/tegaki.md.\n"
         "export const catalogTemplates="+json.dumps(rows,ensure_ascii=False,separators=(",",":"))+";\n")
    print(f"{len({row[0] for row in rows})} catalog signs, {len(rows)} font templates")

if __name__=="__main__":
    main()
