package com.stu.drivermobile.data.nmea

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Coordenadas de referencia: Calima El Darién, 3°55.992'N 76°29.706'W (3.9332, -76.4951). */
class NmeaParserTest {

    private val parser = NmeaParser()
    private val delta = 1e-4

    @Test
    fun `GGA con fix devuelve latitud y longitud correctas`() {
        val data = parser.parse("\$GPGGA,123519,0355.9920,N,07629.7060,W,1,08,0.9,1450.0,M,0.0,M,,*56")

        assertNotNull(data)
        assertTrue(data!!.isValid)
        assertEquals(3.9332, data.latitude, delta)
        assertEquals(-76.4951, data.longitude, delta)
        assertEquals(8, data.satellites)
        assertEquals(1450.0, data.altitude, delta)
    }

    @Test
    fun `GGA guarda HDOP como hdop y no como precision en metros`() {
        val data = parser.parse("\$GPGGA,123519,0355.9920,N,07629.7060,W,1,08,0.9,1450.0,M,0.0,M,,*56")!!

        assertEquals(0.9, data.hdop, delta)
        assertEquals(0.0, data.accuracy, delta)
    }

    @Test
    fun `RMC activo devuelve coordenadas y velocidad en m por s`() {
        val data = parser.parse("\$GPRMC,123519,A,0355.9920,N,07629.7060,W,10.0,084.4,061126,,,A*5E")

        assertNotNull(data)
        assertTrue(data!!.isValid)
        assertEquals(3.9332, data.latitude, delta)
        assertEquals(-76.4951, data.longitude, delta)
        assertEquals(10.0 * 0.514444, data.speed, delta)
        assertEquals(84.4, data.bearing, delta)
    }

    @Test
    fun `admite terminador de linea CRLF`() {
        val data = parser.parse("\$GPGGA,123519,0355.9920,N,07629.7060,W,1,08,0.9,1450.0,M,0.0,M,,*56\r\n")

        assertNotNull(data)
        assertEquals(3.9332, data!!.latitude, delta)
    }

    @Test
    fun `checksum incorrecto se descarta`() {
        assertNull(parser.parse("\$GPGGA,123519,0355.9920,N,07629.7060,W,1,08,0.9,1450.0,M,0.0,M,,*00"))
    }

    @Test
    fun `GGA sin fix se descarta`() {
        assertNull(parser.parse("\$GPGGA,123519,,,,,0,00,,,M,,M,,*6B"))
    }

    @Test
    fun `GST aporta precision pero no posicion valida`() {
        val data = parser.parse("\$GPGST,123519,1.2,3.0,2.0,45.0,3.0,4.0,5.0*45")

        assertNotNull(data)
        assertFalse(data!!.isValid)
        assertEquals(5.0, data.accuracy, delta)
    }

    @Test
    fun `tramas no soportadas devuelven null`() {
        assertNull(parser.parse("\$GPGSV,3,1,11,03,03,111,00,04,15,270,00,06,01,010,00,13,06,292,00*74"))
        assertNull(parser.parse("texto invalido"))
    }
}
