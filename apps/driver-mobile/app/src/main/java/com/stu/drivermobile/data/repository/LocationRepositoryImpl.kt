package com.stu.drivermobile.data.repository

import android.content.Context
import android.content.Intent
import com.stu.drivermobile.data.datasource.firestore.FirestoreLocationDataSource
import com.stu.drivermobile.data.model.LocationUpdate
import com.stu.drivermobile.data.model.NmeaData
import com.stu.drivermobile.data.nmea.NmeaParser
import com.stu.drivermobile.domain.repository.LocationRepository
import com.stu.drivermobile.service.LocationForegroundService
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class LocationRepositoryImpl @Inject constructor(
    private val context: Context,
    private val locationDataSource: FirestoreLocationDataSource,
    private val nmeaParser: NmeaParser
) : LocationRepository {

    private val _isTracking = MutableStateFlow(false)
    private var currentBusId: String? = null

    private val _locationUpdates = MutableSharedFlow<LocationUpdate>(replay = 1)
    val locationUpdates = _locationUpdates.asSharedFlow()

    override suspend fun sendLocationUpdate(busId: String, location: LocationUpdate) {
        // Send to remote (Firestore)
        locationDataSource.sendLocationUpdate(location)
        // Also update local listeners (UI)
        _locationUpdates.emit(location)
    }

    override suspend fun parseNmea(raw: String): NmeaData? {
        return nmeaParser.parse(raw)
    }

    override suspend fun startTracking(busId: String, driverId: String) {
        _isTracking.value = true
        currentBusId = busId
        val intent = Intent(context, LocationForegroundService::class.java).apply {
            action = LocationForegroundService.ACTION_START
            putExtra(LocationForegroundService.EXTRA_BUS_ID, busId)
            putExtra(LocationForegroundService.EXTRA_DRIVER_ID, driverId)
        }
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            context.startForegroundService(intent)
        } else {
            context.startService(intent)
        }
    }

    override suspend fun stopTracking() {
        _isTracking.value = false
        val busIdToClear = currentBusId

        if (!busIdToClear.isNullOrBlank()) {
            runCatching {
                locationDataSource.clearLocation(busIdToClear)
            }.onFailure { error ->
                Timber.e(error, "Error clearing active location for bus: $busIdToClear")
            }
        }

        currentBusId = null
        val intent = Intent(context, LocationForegroundService::class.java).apply {
            action = LocationForegroundService.ACTION_STOP
        }
        context.stopService(intent)
    }

    override fun isTracking(): kotlinx.coroutines.flow.Flow<Boolean> {
        return _isTracking.asStateFlow()
    }

    override fun observeLocationUpdates(): kotlinx.coroutines.flow.Flow<LocationUpdate> {
        return locationUpdates
    }
}