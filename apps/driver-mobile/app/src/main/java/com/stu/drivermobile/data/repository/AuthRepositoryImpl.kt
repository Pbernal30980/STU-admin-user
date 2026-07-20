package com.stu.drivermobile.data.repository

import com.stu.drivermobile.data.datasource.firestore.FirestoreAuthDataSource
import com.stu.drivermobile.data.model.Driver
import com.stu.drivermobile.domain.repository.AuthRepository
import kotlinx.coroutines.flow.Flow
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AuthRepositoryImpl @Inject constructor(
    private val authDataSource: FirestoreAuthDataSource
) : AuthRepository {

    override suspend fun login(email: String, password: String): Driver {
        return authDataSource.login(email, password)
    }

    override suspend fun logout() {
        authDataSource.logout()
    }

    override fun observeAuthState(): Flow<Driver?> = authDataSource.authStateFlow()

    override suspend fun getCurrentUser(): Driver? {
        return authDataSource.getCurrentUser()
    }
}