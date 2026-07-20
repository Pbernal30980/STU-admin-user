package com.stu.drivermobile.presentation.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.stu.drivermobile.data.model.Driver
import com.stu.drivermobile.domain.usecase.auth.LoginUseCase
import com.stu.drivermobile.domain.usecase.auth.ObserveAuthStateUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class LoginViewModel @Inject constructor(
    private val loginUseCase: LoginUseCase,
    private val observeAuthStateUseCase: ObserveAuthStateUseCase
) : ViewModel() {

    private val _uiState = MutableStateFlow<LoginUiState>(LoginUiState.Idle)
    val uiState = _uiState.asStateFlow()

    init {
        observeAuthState()
    }

    private fun observeAuthState() {
        viewModelScope.launch {
            observeAuthStateUseCase().collect { driver ->
                if (driver != null) {
                    _uiState.value = LoginUiState.Success(driver)
                }
            }
        }
    }

    fun login(email: String, password: String) {
        if (email.isBlank() || password.isBlank()) {
            _uiState.value = LoginUiState.Error("Email and password are required")
            return
        }
        _uiState.value = LoginUiState.Loading
        viewModelScope.launch {
            try {
                val driver = loginUseCase(email, password)
                _uiState.value = LoginUiState.Success(driver)
            } catch (exception: Exception) {
                _uiState.value = LoginUiState.Error(exception.message ?: "Login failed")
            }
        }
    }
}

sealed interface LoginUiState {
    object Idle : LoginUiState
    object Loading : LoginUiState
    data class Success(val driver: Driver) : LoginUiState
    data class Error(val message: String) : LoginUiState
}