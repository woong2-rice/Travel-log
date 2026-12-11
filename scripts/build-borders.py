# 굵은 경계선 만들기 — 해안선은 빼고 '맞닿은 경계'만 남긴다
#   data/kr-sido.json      : 국내 시·도끼리 맞닿은 경계 (kr-map.json 좌표)
#   data/world-borders.json: 나라끼리 맞닿은 경계 (world-map.json 원본 좌표 — 앱이 불러올 때 다시 투영)
#
# 경계선은 배경색으로 그려서 '틈'처럼 보인다. 해안선까지 굵게 그리면 작은 섬이 굵은 선에 깎여 사라지고
# 바닷가만 지저분하게 강조돼서, 땅과 땅이 맞닿은 곳만 굵게 그린다.
# kr-map.json / world-map.json 을 다시 만들었으면 이것도 다시 돌린다.
#
# 쓰는 법 (저장소 루트에서):
#   py -m pip install shapely
#   py scripts/build-borders.py
import json, re
from shapely.geometry import Polygon, MultiPolygon, LineString, MultiLineString, GeometryCollection
from shapely.ops import unary_union, linemerge

PAIR = re.compile(r'(-?\d+\.?\d*)[ ,](-?\d+\.?\d*)')

def polys_of(d):
    out = []
    for part in re.split(r'[Zz]', d):
        pts = [(float(a), float(b)) for a, b in PAIR.findall(part)]
        if len(pts) >= 3:
            p = Polygon(pts)
            out.append(p if p.is_valid else p.buffer(0))
    return out

def lines_of(g):
    if g.is_empty: return []
    if isinstance(g, LineString): return [g]
    if isinstance(g, MultiLineString): return list(g.geoms)
    if isinstance(g, GeometryCollection): return [x for gg in g.geoms for x in lines_of(gg)]
    return []

def shared_borders(groups, eps, simplify, min_len):
    unions = {k: unary_union(v) for k, v in groups.items()}
    keys = list(unions)
    segs = []
    for i, a in enumerate(keys):
        A = unions[a]
        for b in keys[i + 1:]:
            B = unions[b]
            if not A.buffer(eps).intersects(B): continue
            inter = A.boundary.intersection(B.buffer(eps))
            segs += lines_of(inter)
    merged = linemerge(MultiLineString([s for s in segs if s.length > 0])) if segs else MultiLineString()
    out = []
    for ln in lines_of(merged):
        ln = ln.simplify(simplify)
        if ln.length < min_len: continue
        out.append('M ' + ' L '.join(f'{x:.1f},{y:.1f}' for x, y in ln.coords))
    return out

# ---- 국내: 시·도 ----
kr = json.load(open('data/kr-map.json', encoding='utf-8'))
g = {}
for r in kr: g.setdefault(r['prov'], []).extend(polys_of(r['d']))
d = shared_borders(g, eps=0.3, simplify=0.15, min_len=1.0)
json.dump([{'id': 'sido-borders', 'name': '시·도 경계', 'd': ' '.join(d)}], open('data/kr-sido.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('국내 시·도 경계', len(d), '줄')

# ---- 세계: 나라 ----
w = json.load(open('data/world-map.json', encoding='utf-8'))
g = {}
for r in w: g.setdefault(r.get('country') or r['name'], []).extend(polys_of(r['d']))
d = shared_borders(g, eps=0.06, simplify=0.05, min_len=0.3)
json.dump([{'id': 'world-borders', 'name': '국경', 'd': ' '.join(d)}], open('data/world-borders.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('국경', len(d), '줄')
