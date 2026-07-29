package com.stu.drivermobile.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.Looper
import androidx.annotation.Nullable
import androidx.core.app.NotificationCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.stu.drivermobile.R
import com.stu.drivermobile.data.model.LocationUpdate
import com.stu.drivermobile.data.model.NmeaData
import com.stu.drivermobile.data.nmea.NmeaParser
import com.stu.drivermobile.presentation.main.MainActivity
import dagger.hilt.android.AndroidEntryPoint
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import timber.log.Timber
import javax.inject.Inject

@AndroidEntryPoint
class LocationForegroundService : Service() {

    companion object {
        const val CHANNEL_ID = "location_tracking_channel"
        const val NOTIFICATION_ID = 1
        const val ACTION_START = "com.stu.drivermobile.START_TRACKING"
        const val ACTION_STOP = "com.stu.drivermobile.STOP_TRACKING"
        const val EXTRA_BUS_ID = "bus_id"
        const val EXTRA_DRIVER_ID = "driver_id"
        
        private const val MIN_DISTANCE_UPDATE = 5.0f // metros
        private const val MAX_TIME_UPDATE_INTERVAL = 30000L // 30 segundos
    }

    @Inject
    lateinit var repository: com.stu.drivermobile.domain.repository.LocationRepository

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private lateinit var notificationManager: NotificationManager
    private lateinit var fusedLocationClient: FusedLocationProviderClient
    private lateinit var locationManager: LocationManager
    private lateinit var nmeaListener: NmeaListener
    private lateinit var nmeaParser: NmeaParser

    private var currentBusId: String = ""
    private var currentDriverId: String = ""
    private var isTracking = false
    
    private var lastSentLocation: Location? = null
    private var lastSentTime: Long = 0L

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(locationResult: LocationResult) {
            locationResult.locations.lastOrNull()?.let { location ->
                if (isTracking) {
                    handleLocationUpdate(location, "fused")
                }
            }
        }
    }

    private val gnssLocationListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            if (isTracking && location.hasAccuracy() && location.accuracy < 50f) {
                handleLocationUpdate(location, "gnss")
            }
        }

        override fun onStatusChanged(provider: String, status: Int, extras: Bundle) {}
        override fun onProviderEnabled(provider: String) {}
        override fun onProviderDisabled(provider: String) {}
    }

    override fun onCreate() {
        super.onCreate()
        notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this)
        locationManager = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        nmeaParser = NmeaParser()
        
        createNotificationChannel()
        nmeaListener = NmeaListener(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                currentBusId = intent.getStringExtra(EXTRA_BUS_ID) ?: ""
                currentDriverId = intent.getStringExtra(EXTRA_DRIVER_ID) ?: ""
                if (currentBusId.isNotEmpty() && currentDriverId.isNotEmpty()) {
                    startTracking()
                }
            }
            ACTION_STOP -> {
                stopTracking()
            }
        }
        return START_STICKY
    }

    private fun startTracking() {
        if (isTracking) return
        if (ContextCompat.checkSelfPermission(
                this,
                android.Manifest.permission.ACCESS_FINE_LOCATION
            ) != android.content.pm.PackageManager.PERMISSION_GRANTED &&
            ContextCompat.checkSelfPermission(
                this,
                android.Manifest.permission.ACCESS_COARSE_LOCATION
            ) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) {
            Timber.e("Location permission not granted, stopping foreground service")
            stopSelf()
            return
        }

        isTracking = true

        val notification = createNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }

        // Start NMEA listener for raw GNSS data
        nmeaListener.start()

        // Start Fused Location Provider
        val locationRequest = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 2000)
            .setWaitForAccurateLocation(true)
            .setMinUpdateIntervalMillis(1000)
            .setMaxUpdateDelayMillis(5000)
            .build()

        try {
            fusedLocationClient.requestLocationUpdates(
                locationRequest,
                locationCallback,
                Looper.getMainLooper()
            )
        } catch (e: SecurityException) {
            Timber.e(e, "Fused location permission not granted")
            stopTracking()
            return
        }

        // Start GNSS location listener
        try {
            locationManager.requestLocationUpdates(
                LocationManager.GPS_PROVIDER,
                1000,
                1f,
                gnssLocationListener,
                Looper.getMainLooper()
            )
        } catch (e: SecurityException) {
            Timber.e(e, "GPS permission not granted")
        }

        Timber.d("Location tracking started for bus: $currentBusId, driver: $currentDriverId")
    }

    private fun stopTracking() {
        if (!isTracking) return
        isTracking = false
        
        lastSentLocation = null
        lastSentTime = 0L

        nmeaListener.stop()
        fusedLocationClient.removeLocationUpdates(locationCallback)
        try {
            locationManager.removeUpdates(gnssLocationListener)
        } catch (e: Exception) {
            Timber.e(e, "Error removing location updates")
        }

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        Timber.d("Location tracking stopped")
    }

    private fun handleLocationUpdate(location: Location, source: String) {
        val currentTime = System.currentTimeMillis()
        val distanceMoved = lastSentLocation?.distanceTo(location) ?: Float.MAX_VALUE

        // Filtro Híbrido: Enviar si se movió más de MIN_DISTANCE o si pasó más de MAX_TIME
        val shouldUpdate = distanceMoved >= MIN_DISTANCE_UPDATE || 
                           (currentTime - lastSentTime) >= MAX_TIME_UPDATE_INTERVAL

        if (!shouldUpdate) {
            Timber.v("Location update skipped: distance=$distanceMoved m, time delta=${currentTime - lastSentTime} ms")
            return
        }

        val nmeaData = nmeaListener.getLatestNmeaData()?.let { raw ->
            nmeaParser.parse(raw)
        }

        var locationUpdate = LocationUpdate(
            latitud = location.latitude,
            longitud = location.longitude,
            timestamp = java.util.Date(location.time),
            speed = location.speed.toDouble(),
            bearing = location.bearing.toDouble(),
            accuracy = location.accuracy.toDouble(),
            altitude = location.altitude.toDouble(),
            source = if (nmeaData?.isValid == true) "nmea" else source,
            busId = currentBusId,
            driverId = currentDriverId
        )

        // Use NMEA data if valid and more accurate
        nmeaData?.let { nmea ->
            if (nmea.isValid) {
                locationUpdate = locationUpdate.copy(
                    latitud = nmea.latitude,
                    longitud = nmea.longitude,
                    altitude = nmea.altitude,
                    speed = nmea.speed,
                    bearing = nmea.bearing,
                    accuracy = nmea.accuracy
                )
            }
        }

        // Send to repository for background updates (Firebase)
        serviceScope.launch {
            try {
                repository.sendLocationUpdate(currentBusId, locationUpdate)
                lastSentLocation = location
                lastSentTime = currentTime
                Timber.d("Location update sent: $source, distance=$distanceMoved m")
            } catch (e: Exception) {
                Timber.e(e, "Error sending location update to repository")
            }
        }
    }

    private fun createNotification(): Notification {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this, 0, intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("STU Conductor")
            .setContentText("Recorrido activo - Bus: $currentBusId")
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Location Tracking",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Foreground service for GPS location tracking"
                setShowBadge(false)
            }
            notificationManager.createNotificationChannel(channel)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        super.onDestroy()
        if (isTracking) stopTracking()
    }
}