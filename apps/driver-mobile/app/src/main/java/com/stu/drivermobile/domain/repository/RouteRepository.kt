package com.stu.drivermobile.domain.repository

import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.data.model.Stop
import kotlinx.coroutines.flow.Flow

interface RouteRepository {
    suspend fun getRoute(routeId: String): Route?
    suspend fun getStops(routeId: String, stopIds: List<String>): List<Stop>
    suspend fun cacheRoute(route: Route, stops: List<Stop>)
    fun observeCachedRoute(routeId: String): Flow<Route?>
    fun observeCachedStops(routeId: String): Flow<List<Stop>>
}