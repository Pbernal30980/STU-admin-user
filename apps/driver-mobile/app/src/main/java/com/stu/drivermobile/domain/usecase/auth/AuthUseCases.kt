package com.stu.drivermobile.domain.usecase.auth

import com.stu.drivermobile.data.model.Driver
import com.stu.drivermobile.domain.repository.AuthRepository
import kotlinx.coroutines.flow.Flow
import javax.inject.Inject

class LoginUseCase @Inject constructor(
    private val authRepository: AuthRepository
) {
    suspend operator fun invoke(email: String, password: String): Driver {
        return authRepository.login(email, password)
    }
}

class ObserveAuthStateUseCase @Inject constructor(
    private val authRepository: AuthRepository
) {
    operator fun invoke(): Flow<Driver?> {
        return authRepository.observeAuthState()
    }
}

class GetCurrentUserUseCase @Inject constructor(
    private val authRepository: AuthRepository
) {
    suspend operator fun invoke(): Driver? {
        return authRepository.getCurrentUser()
    }
}