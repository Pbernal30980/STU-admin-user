package com.stu.drivermobile.domain.repository

import com.stu.drivermobile.data.model.Assignment
import com.stu.drivermobile.data.model.Bus
import kotlinx.coroutines.flow.Flow

interface AssignmentRepository {
    suspend fun getAssignment(driverUid: String): Assignment?
    fun observeAssignment(driverUid: String): Flow<Assignment?>
    suspend fun getAssignedBus(driverUid: String): Bus?
}