package com.stu.drivermobile.service

import android.annotation.SuppressLint
import android.content.Context
import android.location.GnssStatus
import android.location.LocationManager
import android.location.OnNmeaMessageListener
import android.os.Handler
import android.os.HandlerThread
import timber.log.Timber
import java.io.BufferedWriter
import java.io.File
import java.io.FileWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Prueba de concepto NMEA 0183 (TRL 3).
 *
 * Escucha las tramas NMEA crudas del receptor GNSS con OnNmeaMessageListener (API 24+)
 * y las guarda en un log local, una por línea:
 *
 *     hora_dispositivo_ms,timestamp_nmea_ms,trama
 *
 * Archivo: <externalFilesDir>/nmea/nmea_<yyyyMMdd_HHmmss>.log (un archivo por recorrido).
 * Se extrae con: adb pull /sdcard/Android/data/<applicationId>/files/nmea/
 *
 * Las tramas NO se usan para calcular la ubicación que se envía a Firestore; esa proviene
 * del Fused Location Provider.
 */
class NmeaListener(private val context: Context) {

    private var nmeaListener: OnNmeaMessageListener? = null
    private var gnssStatusCallback: GnssStatus.Callback? = null
    private var locationManager: LocationManager? = null
    private var handlerThread: HandlerThread? = null
    private var writer: BufferedWriter? = null

    @Volatile
    var sentenceCount: Long = 0
        private set

    var currentLogFile: File? = null
        private set

    @SuppressLint("MissingPermission")
    fun start() {
        if (nmeaListener != null) return

        val lm = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        locationManager = lm

        val thread = HandlerThread("NmeaLogger").also { it.start() }
        handlerThread = thread
        val handler = Handler(thread.looper)

        writer = openLogFile()
        sentenceCount = 0

        val listener = OnNmeaMessageListener { message, timestamp ->
            if (message.isNullOrBlank() || !message.startsWith("$")) return@OnNmeaMessageListener
            writeLine("${System.currentTimeMillis()},$timestamp,${message.trim()}")
        }
        nmeaListener = listener

        val statusCallback = object : GnssStatus.Callback() {
            override fun onFirstFix(ttffMillis: Int) {
                Timber.d("GNSS first fix: ${ttffMillis}ms")
            }
        }
        gnssStatusCallback = statusCallback

        try {
            lm.addNmeaListener(listener, handler)
            lm.registerGnssStatusCallback(statusCallback, handler)
        } catch (e: SecurityException) {
            Timber.e(e, "Sin permiso de ubicación para escuchar NMEA")
            stop()
        }
    }

    fun stop() {
        locationManager?.let { lm ->
            nmeaListener?.let { lm.removeNmeaListener(it) }
            gnssStatusCallback?.let { lm.unregisterGnssStatusCallback(it) }
        }
        nmeaListener = null
        gnssStatusCallback = null

        val thread = handlerThread
        handlerThread = null
        // Cerrar el archivo en el mismo hilo que escribe, después de las tramas pendientes.
        if (thread != null) {
            Handler(thread.looper).post {
                closeWriter()
                thread.quitSafely()
            }
        } else {
            closeWriter()
        }
        Timber.d("NMEA log cerrado: ${currentLogFile?.absolutePath} ($sentenceCount tramas)")
    }

    private fun openLogFile(): BufferedWriter? {
        return try {
            val dir = File(context.getExternalFilesDir(null) ?: context.filesDir, "nmea")
            if (!dir.exists()) dir.mkdirs()
            val name = "nmea_" + SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date()) + ".log"
            val file = File(dir, name)
            currentLogFile = file
            Timber.d("NMEA log: ${file.absolutePath}")
            BufferedWriter(FileWriter(file, true)).also {
                it.write("device_time_ms,nmea_timestamp_ms,sentence")
                it.newLine()
            }
        } catch (e: Exception) {
            Timber.e(e, "No se pudo crear el log NMEA")
            null
        }
    }

    private fun writeLine(line: String) {
        val w = writer ?: return
        try {
            w.write(line)
            w.newLine()
            sentenceCount++
            if (sentenceCount % 50 == 0L) w.flush()
        } catch (e: Exception) {
            Timber.e(e, "Error escribiendo el log NMEA")
        }
    }

    private fun closeWriter() {
        try {
            writer?.flush()
            writer?.close()
        } catch (e: Exception) {
            Timber.e(e, "Error cerrando el log NMEA")
        }
        writer = null
    }
}
