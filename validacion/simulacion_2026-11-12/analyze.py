import json, statistics as st, sys, os
D = os.path.dirname(os.path.abspath(__file__))
rec = [json.loads(l) for l in open(os.path.join(D, 'record.jsonl'), encoding='utf-8')]
inj = [json.loads(l) for l in open(os.path.join(D, 'inject.jsonl'), encoding='utf-8')]
t0 = inj[0]['t']; rel = lambda t: (t - t0) / 1000
arr = {e['stop']: e['t'] for e in inj if e.get('arrive')}
dep = {e['stop']: e['t'] for e in inj if e.get('depart')}
cut = [e['t'] for e in inj if 'cut' in e]
end = next((e['t'] for e in inj if e.get('end')), None)
print('Paradas (s desde inicio):', {k: round(rel(v)) for k, v in arr.items()}, ' corte:', [round(rel(c)) for c in cut], ' fin:', end and round(rel(end)))
loc = [r for r in rec if r['col'] == 'ubicaciones_activas' and r['exists']]
ts = []; lat = []
for r in loc:
    d = r['data']['timestamp']
    if d not in ts: ts.append(d); lat.append((r['t'] - d) / 1000)
gaps = [(b - a) / 1000 for a, b in zip(ts, ts[1:])]
print(f'Ubicaciones únicas: {len(ts)} (instantáneas recibidas {len(loc)})')
print(f'Intervalos: mediana {st.median(gaps):.1f}s, min {min(gaps):.1f}, max {max(gaps):.1f}; <=6s {sum(g<=6 for g in gaps)}, 6-31s {sum(6<g<=31 for g in gaps)}, >31s {sum(g>31 for g in gaps)}')
print(f'Latencia dispositivo->listener: mediana {st.median(lat):.2f}s, p95 {sorted(lat)[int(.95*len(lat))-1]:.2f}s, max {max(lat):.1f}s')
if len(cut) == 2:
    inside = [t for t in ts if cut[0] <= t <= cut[1]]
    late = [l for t, l in zip(ts, lat) if cut[0] <= t <= cut[1]]
    print(f'Puntos generados durante el corte (60 s): {len(inside)}; latencia de esos: {[round(x,1) for x in late]}')
    big = [g for a,g in zip(ts, gaps) if a < cut[1] and a > cut[0]-10000]
# Comportamiento detenido vs en movimiento
def phase(t):
    for s in dep:
        if arr[s] <= t <= dep[s]: return 'detenido'
    return 'movimiento'
gm = [g for a, g in zip(ts, gaps) if phase(a) == 'movimiento' and phase(a + g*1000) == 'movimiento']
gd = [g for a, g in zip(ts, gaps) if phase(a) == 'detenido' and phase(a + g*1000) == 'detenido']
print(f'Intervalo en movimiento: mediana {st.median(gm):.1f}s (n={len(gm)}); detenido: {[round(g,1) for g in gd]}')
# Error del ETA
eta = [r for r in rec if r['col'] == 'ETA_Vehiculos' and r['exists']]
print(f'Documentos ETA recibidos: {len(eta)}; escrituras de ubicación únicas: {len(ts)}')
errs = []  # (horizonte_real_min, error_min)
for r in eta:
    t = r['t']
    for sid, m in r['data']['etasParadas'].items():
        k = int(sid.split('-')[-1]) - 1
        if k in arr and arr[k] > t:
            real = (arr[k] - t) / 60000
            errs.append((real, m - real, sid == r['data']['proximaParadaId']))
def summ(name, e):
    if not e: return
    ab = [abs(x) for x in e]
    print(f'{name}: n={len(e)} MAE {st.mean(ab):.2f} min, sesgo {st.mean(e):+.2f}, |err|<=1 min {100*sum(a<=1 for a in ab)/len(ab):.0f}%, <=2 min {100*sum(a<=2 for a in ab)/len(ab):.0f}%, max {max(ab):.1f}')
summ('ETA próxima parada', [e for h, e, nx in errs if nx])
summ('ETA todas las paradas', [e for h, e, nx in errs])
for lo, hi in [(0, 2), (2, 5), (5, 10), (10, 30)]:
    summ(f'  horizonte {lo}-{hi} min', [e for h, e, nx in errs if lo <= h < hi])
# Coherencia del ETA durante las paradas (detenido): ¿sube o se congela?
gone = [r for r in rec if r['col'] == 'ETA_Vehiculos' and not r['exists']]
print('ETA borrado al finalizar:', bool(gone))
