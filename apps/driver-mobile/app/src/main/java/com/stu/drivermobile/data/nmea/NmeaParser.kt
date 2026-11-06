package com.stu.drivermobile.data.nmea

import com.stu.drivermobile.data.model.NmeaData
import java.util.*

/**
 * Parser de tramas NMEA 0183 usado en la prueba de concepto (TRL 3).
 *
 * Las tramas crudas se guardan en un log local (ver NmeaListener) y este parser
 * sirve para analizarlas. NO interviene en la ubicación que se envía a Firestore:
 * esa proviene exclusivamente del Fused Location Provider.
 */
class NmeaParser {

    fun parse(raw: String): NmeaData? {
        val sentence = NmeaSentence.parse(raw.trim())
        return if (sentence != null) {
            when (sentence.type) {
                "GGA" -> parseGGA(sentence)
                "RMC" -> parseRMC(sentence)
                "GST" -> parseGST(sentence)
                else -> null
            }
        } else null
    }

    private fun parseGGA(sentence: NmeaSentence): NmeaData? {
        val fixQuality = sentence.getInt(5) ?: 0
        if (fixQuality == 0) return null

        val lat = parseCoordinate(sentence.getField(1), sentence.getField(2), degreeDigits = 2)
        val lon = parseCoordinate(sentence.getField(3), sentence.getField(4), degreeDigits = 3)
        val altitude = sentence.getDouble(8) ?: 0.0
        val satellites = sentence.getInt(6) ?: 0
        val hdop = sentence.getDouble(7) ?: 0.0
        val timestamp = parseTime(sentence.getField(0))

        return NmeaData(
            latitude = lat ?: 0.0,
            longitude = lon ?: 0.0,
            altitude = altitude,
            fixQuality = fixQuality,
            satellites = satellites,
            // HDOP es adimensional: no se interpreta como precisión en metros.
            hdop = hdop,
            timestamp = timestamp,
            isValid = lat != null && lon != null
        )
    }

    private fun parseRMC(sentence: NmeaSentence): NmeaData? {
        val status = sentence.getField(1)
        if (status != "A") return null

        val lat = parseCoordinate(sentence.getField(2), sentence.getField(3), degreeDigits = 2)
        val lon = parseCoordinate(sentence.getField(4), sentence.getField(5), degreeDigits = 3)
        val speedKnots = sentence.getDouble(6) ?: 0.0
        val bearing = sentence.getDouble(7) ?: 0.0
        val timestamp = parseDateTime(sentence.getField(8), sentence.getField(0))

        return NmeaData(
            latitude = lat ?: 0.0,
            longitude = lon ?: 0.0,
            speed = speedKnots * 0.514444, // nudos a m/s
            bearing = bearing,
            fixQuality = 1,
            timestamp = timestamp,
            isValid = lat != null && lon != null
        )
    }

    private fun parseGST(sentence: NmeaSentence): NmeaData? {
        // GST solo aporta la desviación estándar del error (metros); no contiene posición.
        val stdDevLat = sentence.getDouble(5) ?: return null
        val stdDevLon = sentence.getDouble(6) ?: return null

        return NmeaData(
            accuracy = Math.sqrt(stdDevLat * stdDevLat + stdDevLon * stdDevLon),
            isValid = false
        )
    }

    /**
     * Convierte el formato NMEA (d)ddmm.mmmm a grados decimales.
     * La latitud usa 2 dígitos de grados (ddmm.mmmm) y la longitud 3 (dddmm.mmmm).
     */
    private fun parseCoordinate(coordStr: String?, hemisphere: String?, degreeDigits: Int): Double? {
        if (coordStr.isNullOrEmpty() || coordStr.length <= degreeDigits) return null
        val degrees = coordStr.take(degreeDigits).toDoubleOrNull() ?: return null
        val minutes = coordStr.drop(degreeDigits).toDoubleOrNull() ?: return null
        if (minutes >= 60.0) return null
        var decimal = degrees + minutes / 60.0
        when (hemisphere) {
            "S", "W" -> decimal *= -1
            "N", "E" -> Unit
            else -> return null
        }
        return decimal
    }

    private fun parseTime(timeStr: String?): Date {
        return try {
            if (timeStr.isNullOrEmpty()) return Date()
            val hour = timeStr.substring(0, 2).toInt()
            val minute = timeStr.substring(2, 4).toInt()
            val second = timeStr.substring(4, 6).toInt()
            val calendar = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
                set(Calendar.HOUR_OF_DAY, hour)
                set(Calendar.MINUTE, minute)
                set(Calendar.SECOND, second)
                set(Calendar.MILLISECOND, 0)
            }
            calendar.time
        } catch (e: Exception) {
            Date()
        }
    }

    private fun parseDateTime(dateStr: String?, timeStr: String?): Date {
        return try {
            if (dateStr.isNullOrEmpty() || timeStr.isNullOrEmpty()) return Date()
            val day = dateStr.substring(0, 2).toInt()
            val month = dateStr.substring(2, 4).toInt() - 1 // Calendar usa meses base 0
            val year = 2000 + dateStr.substring(4, 6).toInt()
            val hour = timeStr.substring(0, 2).toInt()
            val minute = timeStr.substring(2, 4).toInt()
            val second = timeStr.substring(4, 6).toInt()
            // La hora NMEA está en UTC.
            val calendar = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
                set(year, month, day, hour, minute, second)
                set(Calendar.MILLISECOND, 0)
            }
            calendar.time
        } catch (e: Exception) {
            Date()
        }
    }
}
