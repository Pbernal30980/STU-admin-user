package com.stu.drivermobile.domain.usecase.assignment

import com.stu.drivermobile.data.model.Assignment
import com.stu.drivermobile.data.model.Bus
import com.stu.drivermobile.domain.repository.AssignmentRepository
import kotlinx.coroutines.flow.Flow
import javax.inject.Inject

class GetAssignedBusUseCase @Inject constructor(
    private val assignmentRepository: AssignmentRepository
) {
    suspend operator fun invoke(driverUid: String): Bus? {
        return assignmentRepository.getAssignedBus(driverUid)
    }
}

class ObserveAssignmentUseCase @Inject constructor(
    private val assignmentRepository: AssignmentRepository
) {
    operator fun invoke(driverUid: String): Flow<Assignment?> {
        return assignmentRepository.observeAssignment(driverUid)
    }
}