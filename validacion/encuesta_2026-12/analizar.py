"""Calcula el puntaje SUS, la aceptación y el éxito en las tareas (sección 6.6 y Anexo E).

Uso: python analizar.py   (lee pasajeros_anonimizado.csv)
Columnas: 0 id, 1 fecha, 2 consentimiento, 3-6 perfil, 7 condición (bus en el mapa),
8-9 tareas, 10-19 SUS, 20-25 utilidad, 26 satisfacción, 27-28 comentarios.
"""
import csv, statistics as st

filas = list(csv.reader(open("pasajeros_anonimizado.csv", encoding="utf-8")))
enc, datos = filas[0], filas[1:]
n = len(datos)

def sus(f):
    v = [int(x) for x in f[10:20]]
    return 2.5 * sum((x - 1) if k % 2 == 0 else (5 - x) for k, x in enumerate(v))

def aceptacion(f):
    return st.mean(int(x) for x in f[20:27])

def resumen(nombre, xs):
    q = st.quantiles(xs, n=4)
    print(f"{nombre}: n={len(xs)} media={st.mean(xs):.2f} DE={st.stdev(xs):.2f} "
          f"mediana={st.median(xs):.2f} Q1={q[0]:.2f} Q3={q[2]:.2f} min={min(xs):.2f} max={max(xs):.2f}")

S = [sus(f) for f in datos]
A = [aceptacion(f) for f in datos]
resumen("SUS", S)
print(f"  SUS >= 68: {sum(s >= 68 for s in S)} de {n}")
resumen("Aceptación", A)
print(f"  Aceptación > 4: {sum(a > 4 for a in A)} de {n}")

for j in range(20, 27):
    v = [int(f[j]) for f in datos]
    print(f"  {st.mean(v):.2f} | 4 o 5: {100 * sum(x >= 4 for x in v) / n:.0f} % | {enc[j]}")

for j, t in ((8, "Tarea 1"), (9, "Tarea 2")):
    ok = sum(f[j].startswith("Sí") for f in datos)
    print(f"{t}: {ok} de {n} ({100 * ok / n:.0f} %)")

con_bus = [i for i, f in enumerate(datos) if f[7].startswith("Sí")]
sin_bus = [i for i in range(n) if i not in con_bus]
for nombre, idx in (("Con bus en el mapa", con_bus), ("Sin bus o sin certeza", sin_bus)):
    print(f"{nombre}: n={len(idx)} SUS={st.mean(S[i] for i in idx):.1f} "
          f"aceptación={st.mean(A[i] for i in idx):.2f} "
          f"ETA confiable={st.mean(int(datos[i][21]) for i in idx):.2f}")

# Sensibilidad: sin la persona que no completó las tareas ni la que marcó 5 en los diez ítems SUS
excl = {i for i, f in enumerate(datos) if f[8] == "No pude" or len(set(f[10:20])) == 1}
resumen("SUS sin respuestas atípicas", [S[i] for i in range(n) if i not in excl])
resumen("Aceptación sin respuestas atípicas", [A[i] for i in range(n) if i not in excl])
