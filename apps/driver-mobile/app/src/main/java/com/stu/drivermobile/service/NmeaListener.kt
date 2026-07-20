package com.stu.drivermobile.service

import android.content.Context
import android.location.GnssStatus
import android.location.LocationManager
import android.location.OnNmeaMessageListener
import android.os.Build
import android.os.Handler
import android.os.Looper
import timber.log.Timber

class NmeaListener(private val context: Context) {

    private var nmeaListener: OnNmeaMessageListener? = null
    private var gnssStatusCallback: GnssStatus.Callback? = null
    private var locationManager: LocationManager? = null
    private val handler = Handler(Looper.getMainLooper())

    @Volatile
    private var latestNmea: String = ""

    fun start() {
        locationManager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            nmeaListener = object : OnNmeaMessageListener {
                override fun onNmeaMessage(message: String?, timestamp: Long) {
                    message?.let {
                        if (it.startsWith("$")) {
                            latestNmea = it
                        }
                    }
                }
            }
            locationManager?.addNmeaListener(nmeaListener!!, handler)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            gnssStatusCallback = object : GnssStatus.Callback() {
                override fun onStarted() {
                    Timber.d("GNSS started")
                }

                override fun onStopped() {
                    Timber.d("GNSS stopped")
                }

                override fun onFirstFix(ttffMillis: Int) {
                    Timber.d("GNSS first fix: ${ttffMillis}ms")
                }

                override fun onSatelliteStatusChanged(status: GnssStatus) {
                }
            }
            locationManager?.registerGnssStatusCallback(gnssStatusCallback!!, handler)
        }
    }

    fun stop() {
        locationManager?.let { lm ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                nmeaListener?.let { lm.removeNmeaListener(it) }
                gnssStatusCallback?.let { lm.unregisterGnssStatusCallback(it) }
            }
        }
    }

    fun getLatestNmeaData(): String? {
        return if (latestNmea.isNotEmpty()) latestNmea else null
    }

    fun isReceiving(): Boolean {
        return latestNmea.isNotEmpty()
    }
}