package com.stu.drivermobile.domain.usecase.location

import com.stu.drivermobile.data.model.LocationUpdate
import com.stu.drivermobile.data.model.NmeaData
import com.stu.drivermobile.domain.repository.LocationRepository
import javax.inject.Inject

class StartLocationTrackingUseCase @Inject constructor(
    private val locationRepository: LocationRepository
) {
    suspend operator fun invoke(busId: String, driverId: String, routeId: String = "") {
        locationRepository.startTracking(busId, driverId, routeId)
    }
}

class StopLocationTrackingUseCase @Inject constructor(
    private val locationRepository: LocationRepository
) {
    suspend operator fun invoke() {
        locationRepository.stopTracking()
    }
}

class SendLocationUpdateUseCase @Inject constructor(
    private val locationRepository: LocationRepository
) {
    suspend operator fun invoke(busId: String, location: LocationUpdate) {
        locationRepository.sendLocationUpdate(busId, location)
    }
}

class ParseNmeaUseCase @Inject constructor(
    private val locationRepository: LocationRepository
) {
    suspend operator fun invoke(raw: String): NmeaData? {
        return locationRepository.parseNmea(raw)
    }
}

class ObserveTrackingStateUseCase @Inject constructor(
    private val locationRepository: LocationRepository
) {
    operator fun invoke() = locationRepository.isTracking()
}

class ObserveLocationUpdatesUseCase @Inject constructor(
    private val locationRepository: LocationRepository
) {
    operator fun invoke() = locationRepository.observeLocationUpdates()
}