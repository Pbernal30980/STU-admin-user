import gzip, sys, statistics as st, collections, datetime as dt
def ck(s):
    try:
        body, c = s[1:].split('*', 1)
    except ValueError:
        return False
    x = 0
    for ch in body: x ^= ord(ch)
    return f'{x:02X}' == c.strip()[:2].upper()
for path in sys.argv[1:]:
    n = 0; okc = 0; types = collections.Counter(); gga = 0; fix = 0; sats = []; hdop = []; t0 = t1 = None; first_fix = None; fix_secs = set(); secs = set()
    abrir = gzip.open if path.endswith('.gz') else open  # los registros se entregan comprimidos
    with abrir(path, 'rt', encoding='ascii', errors='replace') as f:
        next(f)
        for line in f:
            p = line.rstrip('\n').split(',', 2)
            if len(p) < 3: continue
            t = int(p[0]); s = p[2]; n += 1
            t0 = t0 or t; t1 = t
            if ck(s): okc += 1
            typ = s[3:6] if len(s) > 6 else '?'; types[typ] += 1
            secs.add(t // 1000)
            if typ == 'GGA':
                fl = s.split('*')[0].split(',')
                gga += 1
                q = int(fl[6]) if fl[6].isdigit() else 0
                if q > 0:
                    fix += 1; fix_secs.add(t // 1000)
                    if first_fix is None: first_fix = t
                    if fl[7].isdigit(): sats.append(int(fl[7]))
                    try: hdop.append(float(fl[8]))
                    except ValueError: pass
    loc = lambda ms: dt.datetime.utcfromtimestamp(ms/1000 - 5*3600).strftime('%H:%M:%S')
    hs = sorted(hdop)
    print(f'== {path.split("/")[-1]}')
    print(f'  tramas {n}, desde {loc(t0)} hasta {loc(t1)} ({(t1-t0)/3600000:.2f} h), checksum valido {100*okc/n:.2f} %')
    print('  tipos:', ', '.join(f'{k} {v}' for k, v in types.most_common(8)))
    print(f'  GGA {gga}; con fix {fix} ({100*fix/gga:.1f} %); primer fix {loc(first_fix)} (+{(first_fix-t0)/1000:.0f} s)')
    print(f'  segundos con fix {len(fix_secs)} de {len(secs)} con tramas ({100*len(fix_secs)/len(secs):.1f} %)')
    print(f'  satelites usados: mediana {st.median(sats)}, min {min(sats)}, max {max(sats)}')
    print(f'  HDOP: mediana {st.median(hs):.2f}, p95 {hs[int(.95*len(hs))-1]:.2f}, <=2: {100*sum(h<=2 for h in hs)/len(hs):.1f} %')
