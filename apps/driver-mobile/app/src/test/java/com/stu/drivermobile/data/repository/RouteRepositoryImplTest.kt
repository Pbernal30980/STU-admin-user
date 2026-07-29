package com.stu.drivermobile.data.repository

import com.stu.drivermobile.data.datasource.firestore.FirestoreRouteDataSource
import com.stu.drivermobile.data.datasource.local.RouteDao
import com.stu.drivermobile.data.datasource.local.StopDao
import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.data.model.Stop
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RouteRepositoryImplTest {

    private val remoteDataSource = mockk<FirestoreRouteDataSource>()
    private val routeDao = mockk<RouteDao>()
    private val stopDao = mockk<StopDao>()

    @Test
    fun `getRoute should return cached route without calling remote`() = runTest {
        val cachedRoute = Route(id = "route-1", nombre = "Ruta Centro")
        coEvery { routeDao.getRouteSync("route-1") } returns cachedRoute

        val repository = RouteRepositoryImpl(remoteDataSource, routeDao, stopDao)
        val result = repository.getRoute("route-1")

        assertEquals(cachedRoute, result)
        coVerify(exactly = 1) { routeDao.getRouteSync("route-1") }
        coVerify(exactly = 0) { remoteDataSource.getRoute(any()) }
    }

    @Test
    fun `getRoute should fetch and cache remote route when cache is empty`() = runTest {
        val remoteRoute = Route(id = "route-2", nombre = "Ruta Norte")
        coEvery { routeDao.getRouteSync("route-2") } returns null
        coEvery { remoteDataSource.getRoute("route-2") } returns remoteRoute
        coEvery { routeDao.insertRoute(remoteRoute) } returns Unit

        val repository = RouteRepositoryImpl(remoteDataSource, routeDao, stopDao)
        val result = repository.getRoute("route-2")

        assertEquals(remoteRoute, result)
        coVerify(exactly = 1) { remoteDataSource.getRoute("route-2") }
        coVerify(exactly = 1) { routeDao.insertRoute(remoteRoute) }
    }

    @Test
    fun `getStops should use routeId for local lookup and return cache when complete`() = runTest {
        val stopIds = listOf("s1", "s2")
        val cachedStops = listOf(
            Stop(id = "s1", routeId = "route-9"),
            Stop(id = "s2", routeId = "route-9"),
        )

        coEvery { stopDao.getStopsForRouteSync("route-9") } returns cachedStops

        val repository = RouteRepositoryImpl(remoteDataSource, routeDao, stopDao)
        val result = repository.getStops("route-9", stopIds)

        assertEquals(cachedStops, result)
        // Regression: local cache lookup must use route id, not stop ids.
        coVerify(exactly = 1) { stopDao.getStopsForRouteSync("route-9") }
        coVerify(exactly = 0) { remoteDataSource.getStops(any()) }
    }

    @Test
    fun `getStops should fetch remote and cache with routeId when cache is incomplete`() = runTest {
        val stopIds = listOf("s1", "s2", "s3")
        val remoteStops = listOf(
            Stop(id = "s1"),
            Stop(id = "s2"),
            Stop(id = "s3"),
        )

        coEvery { stopDao.getStopsForRouteSync("route-10") } returns listOf(Stop(id = "s1", routeId = "route-10"))
        coEvery { remoteDataSource.getStops(stopIds) } returns remoteStops
        coEvery { stopDao.insertStops(any()) } returns Unit

        val repository = RouteRepositoryImpl(remoteDataSource, routeDao, stopDao)
        val result = repository.getStops("route-10", stopIds)

        assertEquals(remoteStops, result)
        coVerify(exactly = 1) { remoteDataSource.getStops(stopIds) }
        coVerify(exactly = 1) {
            stopDao.insertStops(match { cached ->
                cached.size == 3 && cached.all { it.routeId == "route-10" }
            })
        }
    }

    @Test
    fun `getRoute should return null when both cache and remote are empty`() = runTest {
        coEvery { routeDao.getRouteSync("missing") } returns null
        coEvery { remoteDataSource.getRoute("missing") } returns null

        val repository = RouteRepositoryImpl(remoteDataSource, routeDao, stopDao)
        val result = repository.getRoute("missing")

        assertNull(result)
        coVerify(exactly = 1) { remoteDataSource.getRoute("missing") }
    }

    @Test
    fun `observe cached data should delegate to daos`() {
        val routeFlow = flowOf(Route(id = "route-7"))
        val stopsFlow = flowOf(listOf(Stop(id = "s7", routeId = "route-7")))
        every { routeDao.getRoute("route-7") } returns routeFlow
        every { stopDao.getStopsForRoute("route-7") } returns stopsFlow

        val repository = RouteRepositoryImpl(remoteDataSource, routeDao, stopDao)

        assertEquals(routeFlow, repository.observeCachedRoute("route-7"))
        assertEquals(stopsFlow, repository.observeCachedStops("route-7"))
        verify(exactly = 1) { routeDao.getRoute("route-7") }
        verify(exactly = 1) { stopDao.getStopsForRoute("route-7") }
    }
}