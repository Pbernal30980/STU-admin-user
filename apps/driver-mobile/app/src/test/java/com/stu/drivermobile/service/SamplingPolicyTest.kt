package com.stu.drivermobile.service

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SamplingPolicyTest {

    private val movingSpeed = 5.5f // ~20 km/h
    private val movingDistance = 27f

    @Test
    fun `el primer punto siempre se envia`() {
        val policy = SamplingPolicy()
        assertTrue(policy.shouldSend(nowMs = 0, speedMps = 0f, distanceFromLastSentM = null))
    }

    @Test
    fun `en movimiento envia cada 5 s`() {
        val policy = SamplingPolicy()
        policy.markSent(0)

        assertFalse(policy.shouldSend(2_000, movingSpeed, 11f))
        assertTrue(policy.shouldSend(5_000, movingSpeed, movingDistance))
    }

    @Test
    fun `tolera el jitter del proveedor`() {
        val policy = SamplingPolicy()
        policy.markSent(0)

        assertTrue(policy.shouldSend(4_900, movingSpeed, movingDistance))
        assertFalse(policy.shouldSend(4_000, movingSpeed, movingDistance))
    }

    @Test
    fun `detenido envia como maximo cada 30 s`() {
        val policy = SamplingPolicy()
        policy.markSent(0)

        assertFalse(policy.shouldSend(5_000, 0.2f, 2f))
        assertFalse(policy.shouldSend(25_000, 0.2f, 2f))
        assertTrue(policy.shouldSend(30_000, 0.2f, 2f))
    }

    @Test
    fun `velocidad baja pero gran desplazamiento cuenta como movimiento`() {
        val policy = SamplingPolicy()
        policy.markSent(0)

        // Algunos proveedores reportan speed=0; el desplazamiento evita clasificarlo como detenido.
        assertTrue(policy.shouldSend(5_000, 0f, 25f))
    }

    @Test
    fun `sin velocidad y sin desplazamiento se considera detenido`() {
        val policy = SamplingPolicy()
        assertTrue(policy.isStopped(speedMps = null, distanceFromLastSentM = 3f))
        assertFalse(policy.isStopped(speedMps = null, distanceFromLastSentM = 15f))
    }

    @Test
    fun `markSent antes de escribir bloquea los fixes siguientes`() {
        val policy = SamplingPolicy()
        assertTrue(policy.shouldSend(0, movingSpeed, null))
        policy.markSent(0)
        assertFalse(policy.shouldSend(1_000, movingSpeed, 5f))
    }

    @Test
    fun `reset permite enviar de inmediato en el siguiente recorrido`() {
        val policy = SamplingPolicy()
        policy.markSent(0)
        policy.reset()
        assertTrue(policy.shouldSend(1_000, 0f, null))
    }
}
