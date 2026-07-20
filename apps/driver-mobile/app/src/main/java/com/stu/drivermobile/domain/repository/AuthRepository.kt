package com.stu.drivermobile.domain.repository

import com.stu.drivermobile.data.model.Driver
import kotlinx.coroutines.flow.Flow

interface AuthRepository {
    suspend fun login(email: String, password: String): Driver
    suspend fun logout()
    fun observeAuthState(): Flow<Driver?>
    suspend fun getCurrentUser(): Driver?
}