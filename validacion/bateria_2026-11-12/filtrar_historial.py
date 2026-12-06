"""Filtra el historial de batería: conserva nivel, carga, pantalla, GPS y la app STU;
quita los nombres de otras aplicaciones (tokens con cadena entre comillas)."""
import io, re, sys, collections
src, dst = sys.argv[1], sys.argv[2]
TOKEN = re.compile(r'\s[+-]?[A-Za-z_]+=[^\s"]*:?"[^"]*"')
APP = 'stucalima'
out, quitados, claves = [], 0, collections.Counter()
lineas = io.open(src, encoding='utf-8', errors='replace').read().split('\n')
for ln in lineas:
    if not ln.startswith('  ') and not ln.startswith('Battery History'):
        break  # termina la sección de historial; lo demás son estadísticas por aplicación
    def f(m):
        global quitados
        t = m.group(0)
        if APP in t:
            return t
        quitados += 1
        claves[re.match(r'\s[+-]?([A-Za-z_]+)=', t).group(1)] += 1
        return ''
    ln2 = TOKEN.sub(f, ln)
    # quita también identificadores de uid sueltos (p. ej. top=u0a123) sin cadena
    if re.fullmatch(r'\s+\d\d-\d\d \d\d:\d\d:\d\d\.\d+ \d{3}', ln2):
        continue  # línea sin eventos tras el filtro
    out.append(ln2)
io.open(dst, 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
print(len(lineas), '->', len(out), 'líneas; tokens quitados', quitados)
print(claves.most_common(20))
restantes = collections.Counter(re.findall(r'"([^"]{0,60})', '\n'.join(out)))
print('cadenas que quedan:', restantes.most_common(15))
