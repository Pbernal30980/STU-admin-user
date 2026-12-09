"""Genera la copia publicable de las respuestas de la encuesta de pasajeros.

Uso: python anonimizar.py <csv exportado de Google Forms>
Reemplaza la marca temporal por la fecha y un identificador P01..Pnn.
El formulario no pedía nombre, correo, teléfono ni ubicación.
"""
import csv, sys

filas = list(csv.reader(open(sys.argv[1], encoding="utf-8")))
encabezado, datos = filas[0], filas[1:]
with open("pasajeros_anonimizado.csv", "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f)
    w.writerow(["id", "fecha"] + encabezado[1:])
    for i, fila in enumerate(datos, 1):
        fecha = fila[0].split(" ")[0].replace("/", "-")
        w.writerow([f"P{i:02d}", fecha] + [c.strip() for c in fila[1:]])
print(f"{len(datos)} respuestas anonimizadas")
