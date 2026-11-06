package com.stu.drivermobile.service

/**
 * Política de muestreo de la ubicación del bus.
 *
 * - En movimiento: se envía un punto cada [movingIntervalMs] (5 s, según el anteproyecto).
 * - Detenido: se envía como máximo un punto cada [stoppedIntervalMs] (30 s), a modo de latido.
 *
 * El bus se considera detenido cuando su velocidad es menor a [stoppedSpeedMps] Y se ha
 * desplazado menos de [stoppedDistanceM] desde el último punto enviado.
 *
 * Clase pura (sin dependencias de Android) para poder probarla con pruebas unitarias.
 */
class SamplingPolicy(
    val movingIntervalMs: Long = 5_000L,
    val stoppedIntervalMs: Long = 30_000L,
    val stoppedSpeedMps: Float = 1.0f,
    val stoppedDistanceM: Float = 10.0f,
    /** Margen para el jitter del proveedor (un fix a 4,9 s no debe esperar hasta los 10 s). */
    val jitterToleranceMs: Long = 500L
) {

    private var lastSentAtMs: Long? = null

    /**
     * @param nowMs instante actual (reloj monótono o de pared, siempre el mismo).
     * @param speedMps velocidad reportada, o null si el proveedor no la entrega.
     * @param distanceFromLastSentM distancia al último punto enviado, o null si no hay uno.
     */
    fun shouldSend(nowMs: Long, speedMps: Float?, distanceFromLastSentM: Float?): Boolean {
        val last = lastSentAtMs ?: return true
        val elapsed = nowMs - last
        if (elapsed < 0) return true // el reloj retrocedió: no bloquear el envío

        val isStopped = isStopped(speedMps, distanceFromLastSentM)
        val requiredInterval = if (isStopped) stoppedIntervalMs else movingIntervalMs
        return elapsed >= requiredInterval - jitterToleranceMs
    }

    fun isStopped(speedMps: Float?, distanceFromLastSentM: Float?): Boolean {
        val slow = speedMps == null || speedMps < stoppedSpeedMps
        val barelyMoved = distanceFromLastSentM != null && distanceFromLastSentM < stoppedDistanceM
        return slow && barelyMoved
    }

    /** Debe llamarse ANTES de escribir, para que los puntos siguientes no pasen el filtro. */
    fun markSent(nowMs: Long) {
        lastSentAtMs = nowMs
    }

    fun reset() {
        lastSentAtMs = null
    }
}
