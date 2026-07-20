package com.stu.drivermobile.data.nmea

data class NmeaSentence(
    val talker: String,
    val type: String,
    val fields: List<String>,
    val checksum: String,
    val raw: String
) {
    companion object {
        fun parse(raw: String): NmeaSentence? {
            if (!raw.startsWith("$")) return null
            val parts = raw.split("*")
            if (parts.size != 2) return null
            val sentence = parts[0]
            val checksum = parts[1]
            val fields = sentence.substring(1).split(",")
            if (fields.isEmpty()) return null
            val talkerType = fields[0]
            val talker = if (talkerType.length >= 2) talkerType.substring(0, 2) else ""
            val type = if (talkerType.length > 2) talkerType.substring(2) else ""
            return NmeaSentence(
                talker = talker,
                type = type,
                fields = fields.drop(1),
                checksum = checksum,
                raw = raw
            )
        }
    }

    fun getField(index: Int): String? {
        return if (index < fields.size) fields[index] else null
    }

    fun getInt(index: Int): Int? {
        return getField(index)?.toIntOrNull()
    }

    fun getDouble(index: Int): Double? {
        return getField(index)?.toDoubleOrNull()
    }
}