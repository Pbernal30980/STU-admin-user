package com.stu.drivermobile.data.datasource.firestore

import android.util.Log
import com.google.firebase.firestore.FirebaseFirestore
import com.stu.drivermobile.service.HistoryBatch
import java.util.Date
import java.util.Locale

/**
 * Historial de recorridos:
 *
 *     Historial_Recorridos/{recorridoId}
 *         busId, conductorId, rutaId, inicio, estado ("activo" | "finalizado"), fin, totalPuntos
 *       └─ Puntos_GPS/{nnnn}   indice, cantidad, puntos: [{lat, lng, t, speed, bearing, accuracy}]
 *
 * Las escrituras no esperan confirmación del servidor: sin conexión quedan en la caché offline
 * de Firestore y se sincronizan en orden al reconectar.
 */
class FirestoreHistoryDataSource {

    private companion object {
        const val TAG = "FirestoreHistoryDS"
        const val TRIPS = "Historial_Recorridos"
        const val POINTS = "Puntos_GPS"
    }

    private val db = FirebaseFirestore.getInstance()

    /** Genera el id del recorrido en el dispositivo (funciona sin conexión). */
    fun newTripId(): String = db.collection(TRIPS).document().id

    fun startTrip(tripId: String, busId: String, driverId: String, routeId: String, start: Date) {
        db.collection(TRIPS).document(tripId)
            .set(
                mapOf(
                    "busId" to busId,
                    "conductorId" to driverId,
                    "rutaId" to routeId,
                    "inicio" to start,
                    "estado" to "activo"
                )
            )
            .addOnFailureListener { Log.e(TAG, "Error creando recorrido $tripId", it) }
    }

    fun writeBatch(tripId: String, batch: HistoryBatch) {
        val docId = String.format(Locale.US, "%04d", batch.index)
        db.collection(TRIPS).document(tripId).collection(POINTS).document(docId)
            .set(
                mapOf(
                    "indice" to batch.index,
                    "cantidad" to batch.points.size,
                    "puntos" to batch.points.map { it.toMap() }
                )
            )
            .addOnFailureListener { Log.e(TAG, "Error escribiendo lote $docId del recorrido $tripId", it) }
    }

    fun finishTrip(tripId: String, end: Date, totalPoints: Int) {
        db.collection(TRIPS).document(tripId)
            .update(
                mapOf(
                    "fin" to end,
                    "totalPuntos" to totalPoints,
                    "estado" to "finalizado"
                )
            )
            .addOnFailureListener { Log.e(TAG, "Error cerrando recorrido $tripId", it) }
    }
}
