#!/usr/bin/env python3
"""Converte os dados brutos do OpenStreetMap num arquivo compacto para o Costa Run.
Uso: python3 osm_processar.py <pasta dos blocos .osm> <arquivo .osm do lago> <saida.json> [lon0 lat0 lon1 lat1]
Tudo sai em metros, num plano local: x para leste, z para sul, origem no meio da Ponte JK.
Dados (c) colaboradores do OpenStreetMap, licença ODbL (openstreetmap.org/copyright)."""
import sys, glob, json, math, random, heapq, xml.etree.ElementTree as ET
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union, polygonize, linemerge
from shapely.prepared import prep
from shapely import STRtree

LAT0, LON0 = -15.8240, -47.8300
BBOX = tuple(float(v) for v in sys.argv[4:8]) if len(sys.argv) > 7 else (-47.852, -15.840, -47.808, -15.808)
LAND_Y, ROAD_Y, DECK_H = 2.4, 2.46, 9.0
KX, KZ = 111320 * math.cos(math.radians(LAT0)), 110574
def P(lat, lon): return ((lon - LON0) * KX, -(lat - LAT0) * KZ)
r1 = lambda v: round(v, 1)

def parse(files):
    nodes, ways, rels, ntags = {}, {}, {}, {}
    for f in files:
        for ev, el in ET.iterparse(f):
            if el.tag == 'node':
                nodes[el.get('id')] = P(float(el.get('lat')), float(el.get('lon')))
                t = {x.get('k'): x.get('v') for x in el.findall('tag')}
                if t: ntags[el.get('id')] = t
                el.clear()
            elif el.tag == 'way':
                ways[el.get('id')] = ([n.get('ref') for n in el.findall('nd')], {t.get('k'): t.get('v') for t in el.findall('tag')}); el.clear()
            elif el.tag == 'relation':
                rels[el.get('id')] = ([(m.get('type'), m.get('ref'), m.get('role')) for m in el.findall('member')], {t.get('k'): t.get('v') for t in el.findall('tag')}); el.clear()
    return nodes, ways, rels, ntags

nodes, ways, rels, ntags = parse(sorted(glob.glob(sys.argv[1] + '/*.osm')))
ln, lw, lr, _ = parse([sys.argv[2]])
a0, a1 = P(BBOX[1], BBOX[0]), P(BBOX[3], BBOX[2])
AREA = box(min(a0[0], a1[0]), min(a0[1], a1[1]), max(a0[0], a1[0]), max(a0[1], a1[1]))
inside = lambda p: AREA.bounds[0] <= p[0] <= AREA.bounds[2] and AREA.bounds[1] <= p[1] <= AREA.bounds[3]

# ---------------------------------------------------------------- água e terra
def rel_polys(members, wy, nd):
    out, inn = [], []
    for typ, ref, role in members:
        if typ == 'way' and ref in wy:
            pts = [nd[n] for n in wy[ref][0] if n in nd]
            if len(pts) > 1: (inn if role == 'inner' else out).append(LineString(pts))
    po = unary_union(list(polygonize(unary_union(out)))) if out else Polygon()
    pi = unary_union(list(polygonize(unary_union(inn)))) if inn else Polygon()
    return po.difference(pi)
water = [rel_polys(m, lw, ln) for m, t in lr.values() if t.get('natural') == 'water']
for nd_, t in ways.values():
    if t.get('natural') == 'water' and len(nd_) > 3 and nd_[0] == nd_[-1]: water.append(Polygon([nodes[n] for n in nd_]).buffer(0))
water = unary_union(water).intersection(AREA)
land = AREA.difference(water).buffer(0).simplify(1.2)
polys = [g for g in (land.geoms if land.geom_type == 'MultiPolygon' else [land]) if g.area > 400]
flat = lambda ring: [r1(v) for p in list(ring.coords)[:-1] for v in p]
land_out = [{'o': flat(g.exterior), 'h': [flat(h) for h in g.interiors if Polygon(h).area > 150]} for g in polys]
land = unary_union(polys); land_p = prep(land)

# ---------------------------------------------------------------- vias dirigíveis
CLS = {'motorway': 0, 'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 2, 'unclassified': 3, 'residential': 3, 'living_street': 3, 'service': 4,
       'motorway_link': 5, 'trunk_link': 5, 'primary_link': 5, 'secondary_link': 5, 'tertiary_link': 5}
DEF_LANES = {0: 3, 1: 2, 2: 2, 3: 2, 4: 1, 5: 1}; DEF_MAX = {0: 80, 1: 60, 2: 60, 3: 40, 4: 20, 5: 50}
drive = {}
for wid, (nd_, t) in ways.items():
    h = t.get('highway')
    if h not in CLS or len(nd_) < 2: continue
    if t.get('area') == 'yes' or t.get('access') in ('private', 'no') or t.get('service') in ('parking_aisle', 'driveway', 'drive-through', 'emergency_access'): continue
    drive[wid] = (nd_, t)
use = {}
for nd_, t in drive.values():
    for k, n in enumerate(nd_): use[n] = use.get(n, 0) + (2 if k in (0, len(nd_) - 1) else 1)

def cat(a, b, c, d, t): return tuple(.5 * (2 * b[i] + (-a[i] + c[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (-a[i] + 3 * b[i] - 3 * c[i] + d[i]) * t ** 3) for i in (0, 1))
def ang(a, b, c):
    v1, v2 = (b[0] - a[0], b[1] - a[1]), (c[0] - b[0], c[1] - b[1]); l1, l2 = math.hypot(*v1), math.hypot(*v2)
    return 0 if l1 < .01 or l2 < .01 else abs(math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]))
def smooth(pts, closed):
    """Catmull-Rom entre os vértices originais (que ficam onde estão): tira o aspecto facetado das curvas e rotatórias."""
    n = len(pts); out = []
    g = (lambda i: pts[i % (n - 1)] if closed else pts[max(0, min(n - 1, i))])
    for i in range(n - 1):
        a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2); L = math.hypot(c[0] - b[0], c[1] - b[1]); out.append((b, i))
        bend = max(ang(a, b, c) if (i > 0 or closed) else 0, ang(b, c, d) if (i < n - 2 or closed) else 0)
        if bend > .05 and L > 3.5:
            k = min(8, int(math.ceil(L / 3.5)))
            for q in range(1, k): out.append((cat(a, b, c, d, q / k), None))
    out.append((pts[-1], n - 1)); return out

edges, nid, npos = [], {}, []
def node(key, p):
    if key not in nid: nid[key] = len(npos); npos.append(p)
    return nid[key]
extra = [0]
for wid, (nd_, t) in drive.items():
    c = CLS[t['highway']]; ow = t.get('oneway') in ('yes', '1', 'true') or t.get('junction') in ('roundabout', 'circular') or t['highway'] in ('motorway', 'motorway_link')
    try: lanes = int(t.get('lanes', '').split(';')[0])
    except ValueError: lanes = DEF_LANES[c] if (ow or c >= 3) else DEF_LANES[c] * (2 if c <= 1 else 1)
    lanes = max(1, min(8, lanes)); width = max(lanes * 3.4 + .9, 5.2 if c != 4 else 4.4)
    try: ms = int(t.get('maxspeed', '').split()[0])
    except (ValueError, IndexError): ms = DEF_MAX[c]
    pts = [nodes[n] for n in nd_]; sm = smooth(pts, nd_[0] == nd_[-1] and len(nd_) > 3)
    jk = 'Juscelino' in (t.get('name') or '') and t.get('bridge')
    total = sum(math.hypot(sm[i + 1][0][0] - sm[i][0][0], sm[i + 1][0][1] - sm[i][0][1]) for i in range(len(sm) - 1)) or 1; acc = 0; run = []
    def flush(run):
        if len(run) < 2: return
        keys = []
        for p, oi, y in (run[0], run[-1]):
            if oi is not None: keys.append(nd_[oi])
            else: extra[0] += 1; keys.append('x%d' % extra[0])
        L = sum(math.hypot(run[i + 1][0][0] - run[i][0][0], run[i + 1][0][1] - run[i][0][1]) for i in range(len(run) - 1))
        if L < .5: return
        edges.append({'a': node(keys[0], run[0][0]), 'b': node(keys[1], run[-1][0]), 'p': [r1(v) for p, oi, y in run for v in (p[0], p[1], y)], 'w': r1(width / 2), 'ln': lanes, 'ow': 1 if ow else 0, 'c': c,
                      'br': 2 if jk else 1 if t.get('bridge') else 0, 'ms': ms, 'n': t.get('name') or '', 'L': r1(L), 'wid': wid})
    for i, (p, oi) in enumerate(sm):
        if i: acc += math.hypot(p[0] - sm[i - 1][0][0], p[1] - sm[i - 1][0][1])
        y = ROAD_Y + (DECK_H * (1 - math.cos(2 * math.pi * acc / total)) / 2 if jk else 0)
        if not inside(p): flush(run); run = []; continue
        run.append((p, oi, y))
        if oi is not None and 0 < oi < len(nd_) - 1 and use.get(nd_[oi], 0) > 1: flush(run); run = [(p, oi, y)]
    flush(run)
# só fica o que está ligado ao maior conjunto de ruas: nada de trecho solto onde não se chega dirigindo
par = list(range(len(npos)))
def find(a):
    while par[a] != a: par[a] = par[par[a]]; a = par[a]
    return a
for e in edges: par[find(e['a'])] = find(e['b'])
size = {}
for e in edges: size[find(e['a'])] = size.get(find(e['a']), 0) + e['L']
main = max(size, key=size.get); solto = sum(1 for e in edges if find(e['a']) != main)
edges = [e for e in edges if find(e['a']) == main]

# ---------------------------------------------------------------- circuito principal: as duas pistas da ponte ligadas pelos retornos reais
adj = {}
for k, e in enumerate(edges):
    adj.setdefault(e['a'], []).append((e['b'], k, 1))
    if not e['ow']: adj.setdefault(e['b'], []).append((e['a'], k, -1))
def path(src, dst, ban=()):
    best, pq, prev = {src: 0}, [(0, src)], {}
    while pq:
        d, u = heapq.heappop(pq)
        if u == dst: break
        if d > best.get(u, 1e18): continue
        for v, k, s in adj.get(u, []):
            if k in ban: continue
            nd2 = d + edges[k]['L'] * (1, 1, 1.15, 1.6, 3, 1)[edges[k]['c']]
            if nd2 < best.get(v, 1e18): best[v] = nd2; prev[v] = (u, k, s); heapq.heappush(pq, (nd2, v))
    if dst not in prev and dst != src: return None
    out, u = [], dst
    while u != src: pu, k, s = prev[u]; out.append((k, s)); u = pu
    return out[::-1]
jks = {}
for k, e in enumerate(edges):
    if e['br'] == 2: jks.setdefault(e['wid'], []).append(k)
route = []
if len(jks) >= 2:
    (A, B) = list(jks.values())[:2]; ban = set(A + B)
    p1, p2 = path(edges[A[-1]]['b'], edges[B[0]]['a'], ban), path(edges[B[-1]]['b'], edges[A[0]]['a'], ban)
    if p1 is not None and p2 is not None:
        seq = [(k, 1) for k in A] + p1 + [(k, 1) for k in B] + p2
        for k, s in seq:
            p = edges[k]['p']; tri = [p[i:i + 3] for i in range(0, len(p), 3)]
            route += (tri if s > 0 else tri[::-1])[:-1]
# eixo e largura do tabuleiro da ponte (média das duas pistas), para a laje, as muretas e os arcos
bridge = None
if len(jks) >= 2:
    def line(ks): 
        pts = []
        for k in ks: p = edges[k]['p']; pts += [(p[i], p[i + 1], p[i + 2]) for i in range(0, len(p), 3)]
        return pts
    la, lb = line(A), line(B)[::-1]; LA, LB = LineString([(p[0], p[1]) for p in la]), LineString([(p[0], p[1]) for p in lb]); c = []
    for q in range(0, 121):
        pa, pb = LA.interpolate(q / 120, True), LB.interpolate(q / 120, True); c += [r1((pa.x + pb.x) / 2), r1((pa.y + pb.y) / 2), r1(ROAD_Y + DECK_H * (1 - math.cos(2 * math.pi * q / 120)) / 2)]
    bridge = {'c': c, 'w': r1(LA.distance(LB) / 2 + edges[A[0]]['w'] + 2.2)}

# ---------------------------------------------------------------- prédios, verde, árvores, semáforos
rnd = random.Random(1960); builds = []; shapes = []
# prédios descritos como relação (contorno em vários pedaços, caso do Congresso e de alguns ministérios): entra o contorno de fora
blds = [(wid, nd_, t) for wid, (nd_, t) in ways.items()]
for rid, (mem, t) in rels.items():
    if 'building' not in t: continue
    for typ, ref, role in mem:
        if typ == 'way' and role != 'inner' and ref in ways and 'building' not in ways[ref][1]: blds.append((ref, ways[ref][0], t))
for wid, nd_, t in blds:
    if 'building' not in t or len(nd_) < 4 or nd_[0] != nd_[-1]: continue
    try: g = Polygon([nodes[n] for n in nd_]).buffer(0).simplify(.35)
    except Exception: continue
    if g.geom_type != 'Polygon' or g.area < 14 or not AREA.contains(g.centroid) or not land_p.contains(g.centroid): continue
    hsh = (int(wid) * 2654435761 % 1000) / 1000
    try: h = float(t['height'].replace('m', '').strip())
    except (KeyError, ValueError):
        try: h = float(t['building:levels']) * 3.1 + .6
        except (KeyError, ValueError): h = 3.4 + hsh * 1.2 if g.area < 70 else 4 + hsh * 3.4 if g.area < 450 else 6.5 + hsh * 7 if g.area < 2500 else 9 + hsh * 12
    if t.get('building') in ('roof', 'carport'): h = min(h, 4.2)
    g = Polygon(g.exterior) if g.exterior.is_ccw else Polygon(list(g.exterior.coords)[::-1])
    builds.append({'p': flat(g.exterior), 'h': r1(h), 'k': 1 if t.get('building') in ('roof', 'carport') else 0}); shapes.append(g)
green = []
for wid, (nd_, t) in ways.items():
    if len(nd_) > 3 and nd_[0] == nd_[-1] and (t.get('leisure') in ('park', 'garden', 'nature_reserve') or t.get('landuse') in ('forest', 'grass', 'meadow', 'recreation_ground') or t.get('natural') in ('wood', 'scrub', 'grassland')):
        try: green.append(Polygon([nodes[n] for n in nd_]).buffer(0))
        except Exception: pass
green = unary_union(green).intersection(land) if green else Polygon(); green_p = prep(green)
roads = unary_union([LineString([(e['p'][i], e['p'][i + 1]) for i in range(0, len(e['p']), 3)]).buffer(e['w'] + 2.6) for e in edges]); roads_p = prep(roads)
btree = STRtree(shapes) if shapes else None
trees = []; x0, z0, x1, z1 = AREA.bounds
for _ in range(int(AREA.area / 280)):
    p = Point(rnd.uniform(x0 + 6, x1 - 6), rnd.uniform(z0 + 6, z1 - 6))
    if not land_p.contains(p) or roads_p.contains(p): continue
    if rnd.random() > (.5 if green_p.contains(p) else .1): continue
    if btree is not None and any(shapes[i].distance(p) < 2.5 for i in btree.query(p.buffer(3))): continue
    if land.exterior.distance(p) < 3 if land.geom_type == 'Polygon' else False: continue
    trees += [r1(p.x), r1(p.y)]
node_of = {v: k for k, v in nid.items()}
signals = [[r1(nodes[n][0]), r1(nodes[n][1])] for n, t in ntags.items() if t.get('highway') == 'traffic_signals' and n in nid and find(nid[n]) == main]

for e in edges: del e['wid']
used = sorted({e['a'] for e in edges} | {e['b'] for e in edges}); remap = {o: i for i, o in enumerate(used)}
for e in edges: e['a'], e['b'] = remap[e['a']], remap[e['b']]
out = {'meta': {'nome': 'Brasília', 'origem': [LAT0, LON0], 'credito': 'Dados do mapa © colaboradores do OpenStreetMap (ODbL)', 'landY': LAND_Y},
       'area': [r1(v) for v in AREA.bounds], 'land': land_out, 'nodes': [[r1(npos[o][0]), r1(npos[o][1])] for o in used], 'edges': edges, 'route': [v for p in route for v in p], 'bridge': bridge,
       'b': builds, 'trees': trees, 'signals': signals}
json.dump(out, open(sys.argv[3], 'w'), separators=(',', ':'), ensure_ascii=False)
km = sum(e['L'] for e in edges) / 1000
print(f"vias {len(edges)} trechos, {km:.1f} km, {len(used)} nós, {solto} trechos soltos descartados | prédios {len(builds)} | árvores {len(trees) // 2} | semáforos {len(signals)}")
print(f"terra {len(land_out)} polígonos, {sum(len(l['o']) // 2 for l in land_out)} pontos | água {water.area / 1e6:.2f} km² de {AREA.area / 1e6:.2f} km²")
print(f"circuito {len(route)} pontos" + (f", ponte eixo {len(bridge['c']) // 3} pontos, meia largura {bridge['w']} m" if bridge else ' | PONTE NÃO ENCONTRADA'))
