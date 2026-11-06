package com.stu.drivermobile.service

import java.util.Date

/** Punto GPS del historial, con la marca temporal original del dispositivo. */
data class HistoryPoint(
    val lat: Double,
    val lng: Double,
    val t: Date,
    val speed: Double,
    val bearing: Double,
    val accuracy: Double
) {
    fun toMap(): Map<String, Any> = mapOf(
        "lat" to lat,
        "lng" to lng,
        "t" to t,
        "speed" to speed,
        "bearing" to bearing,
        "accuracy" to accuracy
    )
}

/** Lote de puntos listo para escribirse como un documento de Puntos_GPS. */
data class HistoryBatch(val index: Int, val points: List<HistoryPoint>)

/**
 * Agrupa los puntos del recorrido en lotes de [batchSize] para escribir un documento
 * por lote en lugar de uno por punto (control de costos de Firestore, decisión 10).
 *
 * Clase pura, sin dependencias de Android ni Firebase.
 */
class TripHistoryBuffer(val batchSize: Int = 60) {

    init {
        require(batchSize > 0) { "batchSize debe ser positivo" }
    }

    private val pending = mutableListOf<HistoryPoint>()
    private var nextIndex = 0

    var totalPoints: Int = 0
        private set

    /** Agrega un punto; devuelve un lote completo cuando se alcanza [batchSize]. */
    @Synchronized
    fun add(point: HistoryPoint): HistoryBatch? {
        pending.add(point)
        totalPoints++
        return if (pending.size >= batchSize) takeBatch() else null
    }

    /** Devuelve el lote incompleto pendiente (al cerrar el recorrido), o null si no hay puntos. */
    @Synchronized
    fun drain(): HistoryBatch? = if (pending.isEmpty()) null else takeBatch()

    @Synchronized
    fun reset() {
        pending.clear()
        nextIndex = 0
        totalPoints = 0
    }

    private fun takeBatch(): HistoryBatch {
        val batch = HistoryBatch(nextIndex, pending.toList())
        pending.clear()
        nextIndex++
        return batch
    }
}
