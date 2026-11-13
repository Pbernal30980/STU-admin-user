package com.stu.drivermobile.service

/**
 * Vigila que las ubicaciones enviadas a Firestore sean confirmadas por el servidor.
 *
 * Motivo (prueba de campo del 2026-11-07): la conexión del cliente de Firestore quedó "medio
 * abierta" cerca de dos horas; el teléfono creía estar conectado, no reportaba error y todas las
 * escrituras quedaron en la cola local hasta que un cambio de red forzó la reconexión. La captura
 * GPS siguió completa, pero el bus apareció inactivo para los pasajeros.
 *
 * Regla: si hay escrituras sin confirmar y pasan más de [stallThresholdMs] sin ningún avance
 * (confirmación del servidor), la entrega se considera atascada y se pide reconectar
 * (como máximo una vez cada [reconnectCooldownMs]). Un cambio de red también pide reconectar,
 * con un margen de [networkChangeDebounceMs] para no reaccionar a cada oscilación.
 *
 * Clase pura (sin dependencias de Android); todos los tiempos usan el mismo reloj monótono.
 */
class DeliveryWatchdog(
    val stallThresholdMs: Long = 45_000L,
    val reconnectCooldownMs: Long = 60_000L,
    val networkChangeDebounceMs: Long = 10_000L
) {

    private var outstanding = 0
    /** Último avance: respuesta del servidor o inicio de una espera con la cola vacía. */
    private var lastProgressMs: Long? = null
    private var lastReconnectMs: Long? = null

    /** Momento de la última confirmación del servidor (o del inicio del recorrido). */
    var lastConfirmedAtMs: Long? = null
        private set

    fun reset(nowMs: Long) {
        outstanding = 0
        lastProgressMs = null
        lastReconnectMs = null
        lastConfirmedAtMs = nowMs
    }

    fun onWriteQueued(nowMs: Long) {
        if (outstanding == 0) lastProgressMs = nowMs
        outstanding++
    }

    /** El servidor respondió (confirmó o rechazó): la conexión funciona. */
    fun onWriteSettled(nowMs: Long, confirmed: Boolean) {
        if (outstanding > 0) outstanding--
        lastProgressMs = nowMs
        if (confirmed) lastConfirmedAtMs = nowMs
    }

    val pendingWrites: Int get() = outstanding

    fun isStalled(nowMs: Long): Boolean {
        val since = lastProgressMs ?: return false
        return outstanding > 0 && nowMs - since > stallThresholdMs
    }

    /** true si corresponde forzar la reconexión ahora; en ese caso la registra. */
    fun shouldReconnect(nowMs: Long, networkAvailable: Boolean): Boolean {
        if (!networkAvailable || !isStalled(nowMs)) return false
        if (lastReconnectMs?.let { nowMs - it < reconnectCooldownMs } == true) return false
        markReconnect(nowMs)
        return true
    }

    /** Cambio de red por defecto (por ejemplo Wi-Fi → datos): reconectar salvo que sea muy seguido. */
    fun shouldReconnectOnNetworkChange(nowMs: Long): Boolean {
        if (lastReconnectMs?.let { nowMs - it < networkChangeDebounceMs } == true) return false
        markReconnect(nowMs)
        return true
    }

    private fun markReconnect(nowMs: Long) {
        // El atraso no se reinicia: sigue visible para el conductor hasta que llegue una
        // confirmación real. La espera entre intentos la da [reconnectCooldownMs].
        lastReconnectMs = nowMs
    }
}
