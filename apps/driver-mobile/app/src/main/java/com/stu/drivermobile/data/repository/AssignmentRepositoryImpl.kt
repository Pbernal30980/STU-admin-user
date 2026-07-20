package com.stu.drivermobile.data.repository

import com.stu.drivermobile.data.datasource.firestore.FirestoreAssignmentDataSource
import com.stu.drivermobile.data.datasource.firestore.FirestoreRouteDataSource
import com.stu.drivermobile.data.model.Assignment
import com.stu.drivermobile.data.model.Bus
import com.stu.drivermobile.domain.repository.AssignmentRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AssignmentRepositoryImpl @Inject constructor(
    private val assignmentDataSource: FirestoreAssignmentDataSource,
    private val routeDataSource: FirestoreRouteDataSource
) : AssignmentRepository {

    override suspend fun getAssignment(driverUid: String): Assignment? {
        return assignmentDataSource.getAssignment(driverUid)
    }

    override fun observeAssignment(driverUid: String): Flow<Assignment?> {
        return assignmentDataSource.observeAssignment(driverUid)
    }

    override suspend fun getAssignedBus(driverUid: String): Bus? {
        return assignmentDataSource.getAssignedBus(driverUid)
    }
}