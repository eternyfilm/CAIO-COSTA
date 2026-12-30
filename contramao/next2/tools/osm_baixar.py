#!/usr/bin/env python3
"""Baixa do OpenStreetMap (API oficial, em blocos) os dados brutos de uma região.
Uso: python3 osm_baixar.py <pasta de saída> <lon0> <lat0> <lon1> <lat1> [blocos por lado]
Dados (c) colaboradores do OpenStreetMap, licença ODbL. Rode uma vez; o jogo nunca consulta a API."""
import sys, os, time, urllib.request
out, lon0, lat0, lon1, lat1 = sys.argv[1], *map(float, sys.argv[2:6]); n = int(sys.argv[6]) if len(sys.argv) > 6 else 4
os.makedirs(out, exist_ok=True)
for i in range(n):
    for j in range(n):
        f = os.path.join(out, f"t{i}_{j}.osm")
        if os.path.exists(f) and os.path.getsize(f) > 200: continue
        a, b = lon0 + (lon1 - lon0) * i / n, lon0 + (lon1 - lon0) * (i + 1) / n; c, d = lat0 + (lat1 - lat0) * j / n, lat0 + (lat1 - lat0) * (j + 1) / n
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={a:.6f},{c:.6f},{b:.6f},{d:.6f}"
        for tent in range(4):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "costarun-mapbuild/1.0"})
                with urllib.request.urlopen(req, timeout=120) as r: data = r.read()
                open(f, "wb").write(data); print(f, len(data)); break
            except Exception as e: print("falhou", f, e); time.sleep(4 + tent * 6)
        time.sleep(1.5)
