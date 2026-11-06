package com.stu.drivermobile.domain.repository

import com.stu.drivermobile.data.model.LocationUpdate
import com.stu.drivermobile.data.model.NmeaData
import kotlinx.coroutines.flow.Flow

interface LocationRepository {
    suspend fun sendLocationUpdate(busId: String, location: LocationUpdate)
    suspend fun parseNmea(raw: String): NmeaData?
    suspend fun startTracking(busId: String, driverId: String, routeId: String = "")
    suspend fun stopTracking()
    fun isTracking(): Flow<Boolean>
    fun observeLocationUpdates(): Flow<LocationUpdate>
}