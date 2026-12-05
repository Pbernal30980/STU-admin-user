package com.stu.drivermobile.service

import com.stu.drivermobile.R
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.stu.drivermobile.BuildConfig
import com.stu.drivermobile.data.datasource.firestore.FirestoreHistoryDataSource
import com.stu.drivermobile.data.datasource.firestore.FirestoreLocationDataSource
import com.stu.drivermobile.data.model.LocationUpdate
import com.stu.drivermobile.presentation.main.MainActivity
import dagger.hilt.android.AndroidEntryPoint
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Locale
import timber.log.Timber
import javax.inject.Inject

/**
 * Servicio en primer plano que captura la ubicación del bus y la envía a Firestore.
 *
 * - Fuente única: Fused Location Provider con alta precisión, intervalo de 5 s.
 * - Muestreo: 5 s en movimiento y 30 s detenido (ver [SamplingPolicy]).
 * - NMEA 0183: en builds de depuración se registran las tramas crudas en un log local
 *   como prueba de concepto (ver [NmeaListener]); no modifican la ubicación enviada.
 * - Entrega: se vigila que el servidor confirme las escrituras; si la conexión se atasca o
 *   cambia la red se fuerza la reconexión y se avisa al conductor (ver [DeliveryWatchdog]).
 */
@AndroidEntryPoint
class LocationForegroundService : Service() {

    companion object {
        const val CHANNEL_ID = "location_tracking_channel"
        const val NOTIFICATION_ID = 1
        const val ACTION_START = "com.stu.drivermobile.START_TRACKING"
        const val ACTION_STOP = "com.stu.drivermobile.STOP_TRACKING"
        const val EXTRA_BUS_ID = "bus_id"
        const val EXTRA_DRIVER_ID = "driver_id"
        const val EXTRA_ROUTE_ID = "route_id"

        private const val LOCATION_INTERVAL_MS = 5_000L
        private const val SOURCE_FUSED = "fused"
        private const val WATCHDOG_TICK_MS = 15_000L
    }

    @Inject
    lateinit var repository: com.stu.drivermobile.domain.repository.LocationRepository

    @Inject
    lateinit var locationDataSource: FirestoreLocationDataSource

    @Inject
    lateinit var historyDataSource: FirestoreHistoryDataSource

    private val historyBuffer = TripHistoryBuffer(batchSize = 60)
    private var currentTripId: String? = null
    private var currentRouteId: String = ""

    // Main.immediate: la escritura se emite en el mismo orden que los callbacks y antes del
    // borrado final de la ubicación activa (ambos ocurren en el hilo principal).
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var notificationManager: NotificationManager
    private lateinit var fusedLocationClient: FusedLocationProviderClient
    private lateinit var nmeaListener: NmeaListener
    private val samplingPolicy = SamplingPolicy(movingIntervalMs = LOCATION_INTERVAL_MS)

    private var currentBusId: String = ""
    private var currentDriverId: String = ""
    private var isTracking = false

    private var lastSentLocation: Location? = null

    private val deliveryWatchdog = DeliveryWatchdog()
    private var watchdogJob: Job? = null
    private lateinit var connectivityManager: ConnectivityManager
    private var networkCallbackRegistered = false
    private var defaultNetwork: Network? = null
    private var networkAvailable = true
    /** Para no repintar la notificación si el estado no cambió. */
    private var shownStalledSinceMs: Long? = null

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        // Se registra con un Handler del hilo principal: estos métodos corren ahí.
        override fun onAvailable(network: Network) {
            val previous = defaultNetwork
            defaultNetwork = network
            networkAvailable = true
            if (previous != null && previous != network && isTracking &&
                deliveryWatchdog.shouldReconnectOnNetworkChange(SystemClock.elapsedRealtime())
            ) {
                locationDataSource.forceReconnect("cambio de red")
            }
        }

        override fun onLost(network: Network) {
            if (network == defaultNetwork) {
                defaultNetwork = null
                networkAvailable = false
            }
        }

        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
            if (network == defaultNetwork) {
                networkAvailable = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            }
        }
    }

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(locationResult: LocationResult) {
            locationResult.locations.lastOrNull()?.let { location ->
                if (isTracking) {
                    handleLocationUpdate(location)
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this)
        nmeaListener = NmeaListener(this)
        connectivityManager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                currentBusId = intent.getStringExtra(EXTRA_BUS_ID) ?: ""
                currentDriverId = intent.getStringExtra(EXTRA_DRIVER_ID) ?: ""
                currentRouteId = intent.getStringExtra(EXTRA_ROUTE_ID) ?: ""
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
        samplingPolicy.reset()
        lastSentLocation = null
        startDeliveryWatchdog()

        // Historial del recorrido: el id se genera en el dispositivo (funciona sin conexión).
        historyBuffer.reset()
        currentTripId = historyDataSource.newTripId().also { tripId ->
            historyDataSource.startTrip(tripId, currentBusId, currentDriverId, currentRouteId, java.util.Date())
        }

        val notification = createNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }

        // Prueba de concepto NMEA: solo registra tramas crudas en un log local.
        if (BuildConfig.DEBUG) {
            nmeaListener.start()
        }

        val locationRequest = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, LOCATION_INTERVAL_MS)
            .setMinUpdateIntervalMillis(LOCATION_INTERVAL_MS)
            .setMaxUpdateDelayMillis(LOCATION_INTERVAL_MS)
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

        Timber.d("Location tracking started for bus: $currentBusId, driver: $currentDriverId")
    }

    private fun stopTracking() {
        if (!isTracking) return
        isTracking = false

        lastSentLocation = null
        samplingPolicy.reset()
        stopDeliveryWatchdog()

        if (BuildConfig.DEBUG) {
            nmeaListener.stop()
        }
        fusedLocationClient.removeLocationUpdates(locationCallback)

        // Cerrar el historial: último lote incompleto + datos de cierre del recorrido.
        currentTripId?.let { tripId ->
            historyBuffer.drain()?.let { historyDataSource.writeBatch(tripId, it) }
            historyDataSource.finishTrip(tripId, java.util.Date(), historyBuffer.totalPoints)
        }
        currentTripId = null
        historyBuffer.reset()

        // Retirar la ubicación activa; queda en cola detrás de la última escritura.
        if (currentBusId.isNotEmpty()) {
            locationDataSource.clearLocation(currentBusId)
        }

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        Timber.d("Location tracking stopped")
    }

    private fun handleLocationUpdate(location: Location) {
        val nowMs = SystemClock.elapsedRealtime()
        val distanceMoved = lastSentLocation?.distanceTo(location)
        val speed = if (location.hasSpeed()) location.speed else null

        if (!samplingPolicy.shouldSend(nowMs, speed, distanceMoved)) {
            Timber.v("Location update skipped: speed=$speed m/s, distance=$distanceMoved m")
            return
        }

        // Se marca ANTES de escribir para que los fixes siguientes no pasen el filtro
        // mientras la escritura está pendiente (por ejemplo, sin conexión).
        samplingPolicy.markSent(nowMs)
        lastSentLocation = location

        val locationUpdate = LocationUpdate(
            latitud = location.latitude,
            longitud = location.longitude,
            // Marca temporal original del dispositivo (no serverTimestamp).
            timestamp = java.util.Date(location.time),
            speed = location.speed.toDouble(),
            bearing = location.bearing.toDouble(),
            accuracy = location.accuracy.toDouble(),
            altitude = location.altitude.toDouble(),
            source = SOURCE_FUSED,
            busId = currentBusId,
            driverId = currentDriverId
        )

        deliveryWatchdog.onWriteQueued(nowMs)
        serviceScope.launch {
            try {
                repository.sendLocationUpdate(currentBusId, locationUpdate)
                Timber.d("Location update queued: stopped=${samplingPolicy.isStopped(speed, distanceMoved)}")
            } catch (e: Exception) {
                Timber.e(e, "Error sending location update to repository")
            }
        }

        // Historial: se agrupa en lotes; solo se escribe un documento cada 60 puntos.
        val tripId = currentTripId ?: return
        historyBuffer.add(
            HistoryPoint(
                lat = location.latitude,
                lng = location.longitude,
                t = java.util.Date(location.time),
                speed = location.speed.toDouble(),
                bearing = location.bearing.toDouble(),
                accuracy = location.accuracy.toDouble()
            )
        )?.let { batch -> historyDataSource.writeBatch(tripId, batch) }
    }

    private fun startDeliveryWatchdog() {
        deliveryWatchdog.reset(SystemClock.elapsedRealtime())
        shownStalledSinceMs = null
        locationDataSource.onWriteSettled = { confirmed ->
            deliveryWatchdog.onWriteSettled(SystemClock.elapsedRealtime(), confirmed)
            refreshDeliveryNotification()
        }

        defaultNetwork = connectivityManager.activeNetwork
        networkAvailable = defaultNetwork != null
        try {
            connectivityManager.registerDefaultNetworkCallback(networkCallback, Handler(Looper.getMainLooper()))
            networkCallbackRegistered = true
        } catch (e: RuntimeException) {
            Timber.e(e, "No se pudo registrar el callback de red")
        }

        watchdogJob?.cancel()
        watchdogJob = serviceScope.launch {
            while (isActive) {
                delay(WATCHDOG_TICK_MS)
                val nowMs = SystemClock.elapsedRealtime()
                if (deliveryWatchdog.shouldReconnect(nowMs, networkAvailable)) {
                    locationDataSource.forceReconnect(
                        "${deliveryWatchdog.pendingWrites} escrituras sin confirmar"
                    )
                }
                refreshDeliveryNotification()
            }
        }
    }

    private fun stopDeliveryWatchdog() {
        watchdogJob?.cancel()
        watchdogJob = null
        locationDataSource.onWriteSettled = null
        if (networkCallbackRegistered) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback)
            } catch (e: IllegalArgumentException) {
                Timber.w(e, "El callback de red ya no estaba registrado")
            }
            networkCallbackRegistered = false
        }
        defaultNetwork = null
    }

    /** Actualiza la notificación solo cuando cambia el estado de entrega. */
    private fun refreshDeliveryNotification() {
        if (!isTracking) return
        val nowMs = SystemClock.elapsedRealtime()
        val stalledSince = if (deliveryWatchdog.isStalled(nowMs)) deliveryWatchdog.lastConfirmedAtMs else null
        if (stalledSince == shownStalledSinceMs) return
        shownStalledSinceMs = stalledSince
        notificationManager.notify(NOTIFICATION_ID, createNotification())
    }

    private fun createNotification(): Notification {
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this, 0, intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        val stalledSince = shownStalledSinceMs
        val text = if (stalledSince == null) {
            "Recorrido activo - Bus: $currentBusId"
        } else {
            // Reloj monótono -> hora de pared para mostrarla al conductor.
            val wallMs = System.currentTimeMillis() - (SystemClock.elapsedRealtime() - stalledSince)
            val hour = SimpleDateFormat("HH:mm", Locale.getDefault()).format(java.util.Date(wallMs))
            "Sin conexión con el servidor desde las $hour"
        }
        val detail = if (stalledSince == null) {
            text
        } else {
            "$text. Las ubicaciones se siguen guardando y se enviarán al recuperar la conexión."
        }

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("STU Conductor")
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(detail))
            .setOnlyAlertOnce(true)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    private fun createNotificationChannel() {
        // minSdk 26 (Android 8.0): los canales de notificación siempre están disponibles.
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.tracking_channel_name),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = getString(R.string.tracking_channel_description)
            setShowBadge(false)
        }
        notificationManager.createNotificationChannel(channel)
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        if (isTracking) stopTracking()
        serviceScope.cancel()
        super.onDestroy()
    }
}
