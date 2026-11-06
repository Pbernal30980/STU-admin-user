package com.stu.drivermobile.service

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Date

class TripHistoryBufferTest {

    private fun point(i: Int) = HistoryPoint(
        lat = 3.93 + i * 1e-5,
        lng = -76.49,
        t = Date(1_000L * i),
        speed = 5.5,
        bearing = 90.0,
        accuracy = 4.0
    )

    @Test
    fun `no devuelve lote hasta completar el tamano`() {
        val buffer = TripHistoryBuffer(batchSize = 3)
        assertNull(buffer.add(point(0)))
        assertNull(buffer.add(point(1)))

        val batch = buffer.add(point(2))
        assertNotNull(batch)
        assertEquals(0, batch!!.index)
        assertEquals(3, batch.points.size)
    }

    @Test
    fun `los lotes se numeran en orden y conservan el orden de los puntos`() {
        val buffer = TripHistoryBuffer(batchSize = 2)
        val first = (0..1).mapNotNull { buffer.add(point(it)) }.single()
        val second = (2..3).mapNotNull { buffer.add(point(it)) }.single()

        assertEquals(0, first.index)
        assertEquals(1, second.index)
        assertEquals(Date(2_000L), second.points.first().t)
    }

    @Test
    fun `drain entrega el lote incompleto al cerrar el recorrido`() {
        val buffer = TripHistoryBuffer(batchSize = 60)
        repeat(61) { buffer.add(point(it)) }

        val tail = buffer.drain()
        assertNotNull(tail)
        assertEquals(1, tail!!.index)
        assertEquals(1, tail.points.size)
        assertEquals(61, buffer.totalPoints)
        assertNull(buffer.drain())
    }

    @Test
    fun `reset reinicia indices y contador para el siguiente recorrido`() {
        val buffer = TripHistoryBuffer(batchSize = 2)
        repeat(3) { buffer.add(point(it)) }
        buffer.reset()

        assertEquals(0, buffer.totalPoints)
        assertNull(buffer.drain())
        buffer.add(point(0))
        assertEquals(0, buffer.add(point(1))!!.index)
    }

    @Test
    fun `el mapa del punto usa los nombres esperados por las reglas`() {
        val map = point(1).toMap()
        assertEquals(setOf("lat", "lng", "t", "speed", "bearing", "accuracy"), map.keys)
    }
}
