package com.stu.drivermobile.service

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DeliveryWatchdogTest {

    private fun watchdog() = DeliveryWatchdog().apply { reset(0) }

    @Test
    fun `con confirmaciones normales nunca se considera atascado`() {
        val w = watchdog()
        var t = 0L
        repeat(100) {
            t += 5_000
            w.onWriteQueued(t)
            w.onWriteSettled(t + 300, confirmed = true)
            assertFalse(w.isStalled(t + 4_000))
            assertFalse(w.shouldReconnect(t + 4_000, networkAvailable = true))
        }
        assertEquals(0, w.pendingWrites)
    }

    @Test
    fun `sin confirmaciones por mas de 45 s pide reconectar`() {
        val w = watchdog()
        w.onWriteQueued(1_000)
        w.onWriteQueued(6_000)
        assertFalse(w.shouldReconnect(45_000, networkAvailable = true))
        assertTrue(w.isStalled(46_500))
        assertTrue(w.shouldReconnect(46_500, networkAvailable = true))
    }

    @Test
    fun `sin red no reconecta pero si informa el atraso`() {
        val w = watchdog()
        w.onWriteQueued(0)
        assertTrue(w.isStalled(60_000))
        assertFalse(w.shouldReconnect(60_000, networkAvailable = false))
    }

    @Test
    fun `entre reconexiones espera el tiempo minimo y el atraso sigue visible`() {
        val w = watchdog()
        w.onWriteQueued(0)
        assertTrue(w.shouldReconnect(50_000, networkAvailable = true))
        assertTrue(w.isStalled(70_000))
        assertFalse(w.shouldReconnect(80_000, networkAvailable = true))
        assertTrue(w.shouldReconnect(110_000, networkAvailable = true))
    }

    @Test
    fun `una confirmacion termina el atraso y registra la hora`() {
        val w = watchdog()
        w.onWriteQueued(0)
        w.onWriteQueued(5_000)
        assertTrue(w.isStalled(50_000))
        w.onWriteSettled(51_000, confirmed = true)
        w.onWriteSettled(51_100, confirmed = true)
        assertFalse(w.isStalled(60_000))
        assertEquals(51_100L, w.lastConfirmedAtMs)
    }

    @Test
    fun `un rechazo del servidor cuenta como conexion activa`() {
        val w = watchdog()
        w.onWriteQueued(0)
        w.onWriteSettled(500, confirmed = false)
        assertFalse(w.isStalled(60_000))
        assertEquals(0L, w.lastConfirmedAtMs)
    }

    @Test
    fun `el cambio de red reconecta salvo que sea muy seguido`() {
        val w = watchdog()
        assertTrue(w.shouldReconnectOnNetworkChange(1_000))
        assertFalse(w.shouldReconnectOnNetworkChange(5_000))
        assertTrue(w.shouldReconnectOnNetworkChange(12_000))
    }
}
