package com.stu.drivermobile.data.repository

import com.stu.drivermobile.data.datasource.firestore.FirestoreRouteDataSource
import com.stu.drivermobile.data.datasource.local.RouteDao
import com.stu.drivermobile.data.datasource.local.StopDao
import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.data.model.Stop
import com.stu.drivermobile.domain.repository.RouteRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class RouteRepositoryImpl @Inject constructor(
    private val remoteDataSource: FirestoreRouteDataSource,
    private val routeDao: RouteDao,
    private val stopDao: StopDao
) : RouteRepository {

    override suspend fun getRoute(routeId: String): Route? {
        // Try local first
        val local = routeDao.getRouteSync(routeId)
        if (local != null) return local

        // Fetch from remote
        val remote = remoteDataSource.getRoute(routeId)
        remote?.let { route ->
            routeDao.insertRoute(route)
        }
        return remote
    }

    override suspend fun getStops(routeId: String, stopIds: List<String>): List<Stop> {
        if (stopIds.isEmpty()) return emptyList()
        
        // Try local first using the actual route id.
        val local = stopDao.getStopsForRouteSync(routeId)
        if (local.size == stopIds.size) return local

        // Fetch from remote
        val remote = remoteDataSource.getStops(stopIds)
        if (remote.isNotEmpty()) {
            // Cache stops with routeId for future queries
            val stopsWithRouteId = remote.map { stop ->
                stop.apply { this.routeId = routeId }
            }
            stopDao.insertStops(stopsWithRouteId)
        }
        return remote
    }

    override suspend fun cacheRoute(route: Route, stops: List<Stop>) {
        routeDao.insertRoute(route)
        val stopsWithRouteId = stops.map { it.apply { routeId = route.id } }
        stopDao.insertStops(stopsWithRouteId)
    }

    override fun observeCachedRoute(routeId: String): Flow<Route?> {
        return routeDao.getRoute(routeId)
    }

    override fun observeCachedStops(routeId: String): Flow<List<Stop>> {
        return stopDao.getStopsForRoute(routeId)
    }
}