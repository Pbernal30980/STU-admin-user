package com.stu.drivermobile.data.nmea

import com.stu.drivermobile.data.model.NmeaData
import java.util.*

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

        val lat = parseCoordinate(sentence.getField(1), sentence.getField(2))
        val lon = parseCoordinate(sentence.getField(3), sentence.getField(4))
        val altitude = sentence.getDouble(8) ?: 0.0
        val satellites = sentence.getInt(6) ?: 0
        val hdop = sentence.getDouble(7) ?: 0.0
        val timeStr = sentence.getField(0)
        val timestamp = parseTime(timeStr)

        return NmeaData(
            latitude = lat,
            longitude = lon,
            altitude = altitude,
            fixQuality = fixQuality,
            satellites = satellites,
            accuracy = hdop,
            timestamp = timestamp,
            isValid = lat != 0.0 && lon != 0.0
        )
    }

    private fun parseRMC(sentence: NmeaSentence): NmeaData? {
        val status = sentence.getField(1)
        if (status != "A") return null

        val lat = parseCoordinate(sentence.getField(2), sentence.getField(3))
        val lon = parseCoordinate(sentence.getField(4), sentence.getField(5))
        val speedKnots = sentence.getDouble(6) ?: 0.0
        val bearing = sentence.getDouble(7) ?: 0.0
        val dateStr = sentence.getField(8)
        val timeStr = sentence.getField(0)
        val timestamp = parseDateTime(dateStr, timeStr)

        return NmeaData(
            latitude = lat,
            longitude = lon,
            speed = speedKnots * 0.514444, // knots to m/s
            bearing = bearing,
            fixQuality = 1,
            timestamp = timestamp,
            isValid = lat != 0.0 && lon != 0.0
        )
    }

    private fun parseGST(sentence: NmeaSentence): NmeaData? {
        // GST provides accuracy information
        val rms = sentence.getDouble(1) ?: 0.0
        val stdDevLat = sentence.getDouble(2) ?: 0.0
        val stdDevLon = sentence.getDouble(3) ?: 0.0
        val stdDevAlt = sentence.getDouble(4) ?: 0.0

        return NmeaData(
            accuracy = Math.sqrt(stdDevLat * stdDevLat + stdDevLon * stdDevLon),
            isValid = true
        )
    }

    private fun parseCoordinate(coordStr: String?, hemisphere: String?): Double {
        if (coordStr.isNullOrEmpty()) return 0.0
        val degrees = coordStr.take(if (coordStr.length > 4) 3 else 2).toDoubleOrNull() ?: 0.0
        val minutes = coordStr.drop(if (coordStr.length > 4) 3 else 2).toDoubleOrNull() ?: 0.0
        var decimal = degrees + minutes / 60.0
        if (hemisphere == "S" || hemisphere == "W") decimal *= -1
        return decimal
    }

    private fun parseTime(timeStr: String?): Date {
        return try {
            if (timeStr.isNullOrEmpty()) return Date()
            val hour = timeStr.substring(0, 2).toInt()
            val minute = timeStr.substring(2, 4).toInt()
            val second = timeStr.substring(4, 6).toInt()
            val calendar = Calendar.getInstance().apply {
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
            val month = dateStr.substring(2, 4).toInt() - 1 // Calendar months are 0-based
            val year = 2000 + dateStr.substring(4, 6).toInt()
            val hour = timeStr.substring(0, 2).toInt()
            val minute = timeStr.substring(2, 4).toInt()
            val second = timeStr.substring(4, 6).toInt()
            val calendar = Calendar.getInstance().apply {
                set(year, month, day, hour, minute, second)
                set(Calendar.MILLISECOND, 0)
            }
            calendar.time
        } catch (e: Exception) {
            Date()
        }
    }
}