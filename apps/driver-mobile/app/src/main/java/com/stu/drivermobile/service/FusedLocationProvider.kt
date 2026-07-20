package com.stu.drivermobile.service

import android.content.Context
import android.location.Location
import android.os.Looper
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext

class FusedLocationProvider(private val context: Context) {

    private val fusedLocationClient = LocationServices.getFusedLocationProviderClient(context)
    private var locationCallback: LocationCallback? = null
    private var isRequestingUpdates = false

    suspend fun getLastKnownLocation(): Location? = withContext(Dispatchers.IO) {
        try {
            fusedLocationClient.lastLocation.await()
        } catch (e: Exception) {
            null
        }
    }

    fun requestLocationUpdates(
        intervalMillis: Long = 2000,
        priority: Int = Priority.PRIORITY_HIGH_ACCURACY,
        onLocation: (Location) -> Unit
    ) {
        if (isRequestingUpdates) return
        isRequestingUpdates = true

        val locationRequest = LocationRequest.Builder(priority, intervalMillis)
            .setWaitForAccurateLocation(true)
            .setMinUpdateIntervalMillis(1000)
            .setMaxUpdateDelayMillis(5000)
            .build()

        locationCallback = object : LocationCallback() {
            override fun onLocationResult(locationResult: LocationResult) {
                locationResult.lastLocation?.let { onLocation(it) }
            }
        }

        fusedLocationClient.requestLocationUpdates(
            locationRequest,
            locationCallback!!,
            Looper.getMainLooper()
        )
    }

    fun removeLocationUpdates() {
        if (isRequestingUpdates) {
            locationCallback?.let { fusedLocationClient.removeLocationUpdates(it) }
            isRequestingUpdates = false
        }
    }

    fun createLocationRequest(
        intervalMillis: Long = 2000,
        priority: Int = Priority.PRIORITY_HIGH_ACCURACY
    ): LocationRequest {
        return LocationRequest.Builder(priority, intervalMillis)
            .setWaitForAccurateLocation(true)
            .setMinUpdateIntervalMillis(1000)
            .setMaxUpdateDelayMillis(5000)
            .build()
    }

    suspend fun getCurrentLocation(
        intervalMillis: Long = 2000,
        priority: Int = Priority.PRIORITY_HIGH_ACCURACY
    ): Location? = withContext(Dispatchers.IO) {
        val request = createLocationRequest(intervalMillis, priority)
        val deferred = CompletableDeferred<Location?>()
        
        val callback = object : LocationCallback() {
            override fun onLocationResult(locationResult: LocationResult) {
                locationResult.lastLocation?.let {
                    deferred.complete(it)
                }
            }
        }

        fusedLocationClient.requestLocationUpdates(request, callback, Looper.getMainLooper())
        
        try {
            deferred.await()
        } finally {
            fusedLocationClient.removeLocationUpdates(callback)
        }
    }
}