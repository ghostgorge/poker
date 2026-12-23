"""把霞鹜漫黑（LXGW Marker Gothic，OFL-1.1）裁成只含界面用字的子集。
用法：npm pack @fontsource/lxgw-marker-gothic 解包后 python3 scripts/font.py <解包目录>/files
"""
import glob, re, sys, io, pathlib
from fontTools.ttLib import TTFont
from fontTools.subset import Subsetter, Options
from fontTools.merge import Merger
root = pathlib.Path(__file__).resolve().parent.parent
text = ''.join(p.read_text('utf8') for p in root.glob('src/**/*') if p.suffix in ('.js', '.vue', '.css'))
need = set('损贯') | set(re.findall(r'[\u4e00-\u9fff，。、？！：；（）“”·…—％×÷−]', text)) | set(map(chr, range(32, 127)))
tmp, left = [], set(need)
for f in sorted(glob.glob(sys.argv[1] + '/*-400-normal.woff2')):
    font = TTFont(f)
    hit = {c for c in left if ord(c) in font.getBestCmap()}
    if not hit: continue
    left -= hit
    o = Options(); o.layout_features = []; o.hinting = False; o.glyph_names = False; o.notdef_outline = False
    s = Subsetter(o); s.populate(unicodes=[ord(c) for c in hit]); s.subset(font)
    for t in ('GSUB', 'GPOS', 'GDEF', 'vhea', 'vmtx', 'VORG', 'meta'):
        if t in font: del font[t]
    font.flavor = None
    b = f'/tmp/_f{len(tmp)}.ttf'; font.save(b); tmp.append(b)
m = Merger().merge(tmp)
if '掼' in left:  # 字库没有“掼”，用“损”的提手旁和“贯”拼一个
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.pens.boundsPen import BoundsPen
    gs, cm, em = m.getGlyphSet(), m.getBestCmap(), m['head'].unitsPerEm
    pen = TTGlyphPen(None)
    def contours(ch):
        r = DecomposingRecordingPen(gs); gs[cm[ord(ch)]].draw(r)
        cur = []
        for op in r.value:
            cur.append(op)
            if op[0] in ('closePath', 'endPath'): yield cur; cur = []
    def play(ops, p):
        for op, a in ops: getattr(p, op)(*a)
    for c in contours('损'):
        b = BoundsPen(None); play(c, b)
        if b.bounds[2] < em * .46: play(c, pen)
    for c in contours('贯'): play(c, TransformPen(pen, (.66, 0, 0, .98, em * .35, 0)))
    name = 'uni63BC'
    m.setGlyphOrder(m.getGlyphOrder() + [name])
    m['glyf'][name] = pen.glyph(); m['hmtx'][name] = m['hmtx'][cm[ord('损')]]
    for t in m['cmap'].tables:
        if t.isUnicode(): t.cmap[0x63BC] = name
    left.discard('掼')
m.flavor = 'woff2'
out = root / 'src/assets/marker.woff2'
m.save(out)
print(len(need), '字，缺', ''.join(sorted(left)), out.stat().st_size // 1024, 'KB')
