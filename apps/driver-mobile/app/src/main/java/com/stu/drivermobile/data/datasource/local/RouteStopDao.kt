package com.stu.drivermobile.data.datasource.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.stu.drivermobile.data.model.Assignment
import com.stu.drivermobile.data.model.Bus
import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.data.model.Stop
import kotlinx.coroutines.flow.Flow

@Dao
interface RouteDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertRoute(route: Route)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertRoutes(routes: List<Route>)

    @Query("SELECT * FROM routes WHERE id = :routeId")
    fun getRoute(routeId: String): Flow<Route?>

    @Query("SELECT * FROM routes WHERE id = :routeId")
    suspend fun getRouteSync(routeId: String): Route?

    @Query("DELETE FROM routes")
    suspend fun clearRoutes()
}

@Dao
interface StopDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertStops(stops: List<Stop>)

    @Query("SELECT * FROM stops WHERE routeId = :routeId ORDER BY orden ASC")
    fun getStopsForRoute(routeId: String): Flow<List<Stop>>

    @Query("SELECT * FROM stops WHERE routeId = :routeId ORDER BY orden ASC")
    suspend fun getStopsForRouteSync(routeId: String): List<Stop>

    @Query("DELETE FROM stops")
    suspend fun clearStops()
}

@Dao
interface AssignmentDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAssignment(assignment: Assignment)

    @Query("SELECT * FROM assignments WHERE idConductor = :driverUid")
    fun getAssignment(driverUid: String): Flow<Assignment?>

    @Query("SELECT * FROM assignments WHERE idConductor = :driverUid")
    suspend fun getAssignmentSync(driverUid: String): Assignment?

    @Query("DELETE FROM assignments")
    suspend fun clearAssignments()
}

@Dao
interface BusDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertBus(bus: Bus)

    @Query("SELECT * FROM buses WHERE id = :busId")
    suspend fun getBus(busId: String): Bus?

    @Query("SELECT * FROM buses WHERE driverId = :driverId AND isActive = 1")
    suspend fun getActiveBusForDriver(driverId: String): Bus?

    @Query("DELETE FROM buses")
    suspend fun clearBuses()
}