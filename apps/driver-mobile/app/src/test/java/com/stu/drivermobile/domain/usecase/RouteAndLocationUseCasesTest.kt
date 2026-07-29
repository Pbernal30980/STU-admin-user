package com.stu.drivermobile.domain.usecase

import com.stu.drivermobile.data.model.Bus
import com.stu.drivermobile.data.model.LocationUpdate
import com.stu.drivermobile.data.model.NmeaData
import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.data.model.Stop
import com.stu.drivermobile.domain.repository.AssignmentRepository
import com.stu.drivermobile.domain.repository.LocationRepository
import com.stu.drivermobile.domain.repository.RouteRepository
import com.stu.drivermobile.domain.usecase.assignment.GetAssignedBusUseCase
import com.stu.drivermobile.domain.usecase.location.ObserveLocationUpdatesUseCase
import com.stu.drivermobile.domain.usecase.location.ObserveTrackingStateUseCase
import com.stu.drivermobile.domain.usecase.location.ParseNmeaUseCase
import com.stu.drivermobile.domain.usecase.location.SendLocationUpdateUseCase
import com.stu.drivermobile.domain.usecase.location.StartLocationTrackingUseCase
import com.stu.drivermobile.domain.usecase.location.StopLocationTrackingUseCase
import com.stu.drivermobile.domain.usecase.route.GetAssignedRouteUseCase
import com.stu.drivermobile.domain.usecase.route.GetRouteStopsUseCase
import io.mockk.coEvery
import io.mockk.coJustRun
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Date

class RouteAndLocationUseCasesTest {

    private val assignmentRepository = mockk<AssignmentRepository>()
    private val routeRepository = mockk<RouteRepository>()
    private val locationRepository = mockk<LocationRepository>()

    @Test
    fun `get assigned bus use case should return driver's bus`() = runTest {
        val bus = Bus(id = "bus-1", plate = "STU001", driverId = "driver-1")
        coEvery { assignmentRepository.getAssignedBus("driver-1") } returns bus

        val result = GetAssignedBusUseCase(assignmentRepository)("driver-1")

        assertEquals(bus, result)
        coVerify(exactly = 1) { assignmentRepository.getAssignedBus("driver-1") }
    }

    @Test
    fun `get assigned route use case should return route by id`() = runTest {
        val route = Route(id = "route-1", nombre = "Ruta Centro")
        coEvery { routeRepository.getRoute("route-1") } returns route

        val result = GetAssignedRouteUseCase(routeRepository)("route-1")

        assertEquals(route, result)
    }

    @Test
    fun `get route stops use case should request ordered stops`() = runTest {
        val route = Route(id = "route-9", paradasOrdenadas = listOf("s1", "s2"))
        val stops = listOf(Stop(id = "s1"), Stop(id = "s2"))
        coEvery { routeRepository.getStops("route-9", listOf("s1", "s2")) } returns stops

        val result = GetRouteStopsUseCase(routeRepository)(route)

        assertEquals(stops, result)
    }

    @Test
    fun `start and stop tracking use cases should delegate to repository`() = runTest {
        coJustRun { locationRepository.startTracking("bus-1", "driver-1") }
        coJustRun { locationRepository.stopTracking() }

        StartLocationTrackingUseCase(locationRepository)("bus-1", "driver-1")
        StopLocationTrackingUseCase(locationRepository)()

        coVerify(exactly = 1) { locationRepository.startTracking("bus-1", "driver-1") }
        coVerify(exactly = 1) { locationRepository.stopTracking() }
    }

    @Test
    fun `send location update use case should forward payload`() = runTest {
        val location = LocationUpdate(latitud = 4.1, longitud = -76.1, timestamp = Date(), busId = "bus-1", driverId = "driver-1")
        coJustRun { locationRepository.sendLocationUpdate("bus-1", location) }

        SendLocationUpdateUseCase(locationRepository)("bus-1", location)

        coVerify(exactly = 1) { locationRepository.sendLocationUpdate("bus-1", location) }
    }

    @Test
    fun `parse nmea use case should return parsed data`() = runTest {
        val nmea = NmeaData(latitude = 4.12, longitude = -76.22, isValid = true)
        coEvery { locationRepository.parseNmea("\$GPRMC") } returns nmea

        val result = ParseNmeaUseCase(locationRepository)("\$GPRMC")

        assertEquals(nmea, result)
    }

    @Test
    fun `parse nmea use case should allow null parse result`() = runTest {
        coEvery { locationRepository.parseNmea("invalid") } returns null

        val result = ParseNmeaUseCase(locationRepository)("invalid")

        assertNull(result)
    }

    @Test
    fun `observe tracking and location use cases should expose repository flows`() = runTest {
        val location = LocationUpdate(latitud = 4.2, longitud = -76.2, timestamp = Date(), busId = "bus-1", driverId = "driver-1")
        every { locationRepository.isTracking() } returns flowOf(true)
        every { locationRepository.observeLocationUpdates() } returns flowOf(location)

        val tracking = ObserveTrackingStateUseCase(locationRepository)().first()
        val latestLocation = ObserveLocationUpdatesUseCase(locationRepository)().first()

        assertEquals(true, tracking)
        assertEquals(location, latestLocation)
    }
}
