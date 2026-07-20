package com.stu.drivermobile.domain.usecase.route

import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.data.model.Stop
import com.stu.drivermobile.domain.repository.RouteRepository
import kotlinx.coroutines.flow.Flow
import javax.inject.Inject

class GetAssignedRouteUseCase @Inject constructor(
    private val routeRepository: RouteRepository
) {
    suspend operator fun invoke(routeId: String): Route? {
        return routeRepository.getRoute(routeId)
    }
}

class GetRouteStopsUseCase @Inject constructor(
    private val routeRepository: RouteRepository
) {
    suspend operator fun invoke(route: Route): List<Stop> {
        return routeRepository.getStops(route.id, route.paradasOrdenadas)
    }
}

class ObserveCachedRouteUseCase @Inject constructor(
    private val routeRepository: RouteRepository
) {
    operator fun invoke(routeId: String): Flow<Route?> {
        return routeRepository.observeCachedRoute(routeId)
    }
}

class ObserveCachedStopsUseCase @Inject constructor(
    private val routeRepository: RouteRepository
) {
    operator fun invoke(routeId: String): Flow<List<Stop>> {
        return routeRepository.observeCachedStops(routeId)
    }
}