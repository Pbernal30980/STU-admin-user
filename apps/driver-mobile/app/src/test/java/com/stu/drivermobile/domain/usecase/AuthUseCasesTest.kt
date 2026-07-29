package com.stu.drivermobile.domain.usecase

import com.stu.drivermobile.data.model.Driver
import com.stu.drivermobile.domain.repository.AuthRepository
import com.stu.drivermobile.domain.usecase.auth.GetCurrentUserUseCase
import com.stu.drivermobile.domain.usecase.auth.LoginUseCase
import com.stu.drivermobile.domain.usecase.auth.ObserveAuthStateUseCase
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AuthUseCasesTest {

    private val authRepository = mockk<AuthRepository>()

    @Test
    fun `login use case should delegate to repository`() = runTest {
        val expected = Driver(id = "driver-1", nombre = "Pedro", rol = "DRIVER")
        coEvery { authRepository.login("driver@stu.com", "123456") } returns expected

        val result = LoginUseCase(authRepository)("driver@stu.com", "123456")

        assertEquals(expected, result)
        coVerify(exactly = 1) { authRepository.login("driver@stu.com", "123456") }
    }

    @Test
    fun `observe auth state use case should expose repository flow`() = runTest {
        val emissions = listOf(
            null,
            Driver(id = "driver-1", nombre = "Pedro", rol = "DRIVER")
        )
        every { authRepository.observeAuthState() } returns flowOf(*emissions.toTypedArray())

        val collected = ObserveAuthStateUseCase(authRepository)().toList()

        assertEquals(emissions, collected)
    }

    @Test
    fun `get current user use case should return current driver`() = runTest {
        val expected = Driver(id = "driver-2", nombre = "Ana", rol = "DRIVER")
        coEvery { authRepository.getCurrentUser() } returns expected

        val result = GetCurrentUserUseCase(authRepository)()

        assertEquals(expected, result)
    }

    @Test
    fun `get current user use case should return null when session is missing`() = runTest {
        coEvery { authRepository.getCurrentUser() } returns null

        val result = GetCurrentUserUseCase(authRepository)()

        assertNull(result)
    }
}
