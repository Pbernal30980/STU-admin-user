package com.stu.drivermobile.presentation.main

import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.stu.drivermobile.data.model.Assignment
import com.stu.drivermobile.data.model.Bus
import com.stu.drivermobile.data.model.LocationUpdate
import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.domain.usecase.auth.ObserveAuthStateUseCase
import com.stu.drivermobile.domain.usecase.auth.LogoutUseCase
import com.stu.drivermobile.domain.usecase.assignment.GetAssignedBusUseCase
import com.stu.drivermobile.domain.usecase.assignment.ObserveAssignmentUseCase
import com.stu.drivermobile.domain.usecase.location.ObserveLocationUpdatesUseCase
import com.stu.drivermobile.domain.usecase.location.ObserveTrackingStateUseCase
import com.stu.drivermobile.domain.usecase.location.StartLocationTrackingUseCase
import com.stu.drivermobile.domain.usecase.location.StopLocationTrackingUseCase
import com.stu.drivermobile.domain.usecase.route.GetAssignedRouteUseCase
import com.stu.drivermobile.domain.usecase.route.GetRouteStopsUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import android.util.Log
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * ViewModel principal de la pantalla del conductor.
 * Orquesta la autenticación, la asignación de ruta/bus, el seguimiento de ubicación y
 * el estado visual de la app para que la actividad principal pueda renderizar una UI consistente.
 */
@HiltViewModel
class MainViewModel @Inject constructor(
    private val observeAuthStateUseCase: ObserveAuthStateUseCase,
    private val logoutUseCase: LogoutUseCase,
    private val getAssignedBusUseCase: GetAssignedBusUseCase,
    private val observeAssignmentUseCase: ObserveAssignmentUseCase,
    private val getAssignedRouteUseCase: GetAssignedRouteUseCase,
    private val getRouteStopsUseCase: GetRouteStopsUseCase,
    private val startLocationTrackingUseCase: StartLocationTrackingUseCase,
    private val stopLocationTrackingUseCase: StopLocationTrackingUseCase,
    private val observeTrackingStateUseCase: ObserveTrackingStateUseCase,
    private val observeLocationUpdatesUseCase: ObserveLocationUpdatesUseCase
) : ViewModel() {

    companion object {
        private const val TAG = "MainViewModel"
    }

    data class UiState(
        val assignedBus: Bus? = null,
        val assignedRoute: Route? = null,
        val routeStops: List<com.stu.drivermobile.data.model.Stop> = emptyList(),
        val isTracking: Boolean = false,
        val lastLocation: LocationUpdate? = null,
        val currentDriverUid: String? = null
    )

    private val _uiState = MutableLiveData(UiState())
    val uiState: LiveData<UiState> = _uiState

    init {
        observeAuthState()
        observeAssignment()
        observeTrackingState()
        observeLocationUpdates()
    }

    private fun observeAuthState() {
        viewModelScope.launch {
            observeAuthStateUseCase().collectLatest { driver ->
                driver?.let {
                    _uiState.value = _uiState.value?.copy(currentDriverUid = it.id)
                }
            }
        }
    }

    private fun observeAssignment() {
        viewModelScope.launch {
            observeAuthStateUseCase().collectLatest { driver ->
                driver?.let { currentDriver ->
                    observeAssignmentUseCase(currentDriver.id)
                        .catch { error ->
                            Log.e(TAG, "Error observing assignment for driver=${currentDriver.id}", error)
                            _uiState.value = _uiState.value?.copy(
                                assignedBus = null,
                                assignedRoute = null,
                                routeStops = emptyList(),
                                currentDriverUid = currentDriver.id
                            )
                        }
                        .collectLatest { assignment ->
                        if (assignment == null) {
                            _uiState.value = _uiState.value?.copy(
                                assignedBus = null,
                                assignedRoute = null,
                                routeStops = emptyList(),
                                currentDriverUid = currentDriver.id
                            )
                            return@collectLatest
                        }

                        val bus = runCatching { getAssignedBusUseCase(currentDriver.id) }
                            .onFailure { Log.e(TAG, "Error loading assigned bus for driver=${currentDriver.id}", it) }
                            .getOrNull()
                        val route = runCatching { getAssignedRouteUseCase(assignment.idRuta) }
                            .onFailure { Log.e(TAG, "Error loading route=${assignment.idRuta}", it) }
                            .getOrNull()
                        val stops = runCatching {
                            route?.let { getRouteStopsUseCase(it) } ?: emptyList()
                        }.onFailure {
                            Log.e(TAG, "Error loading stops for route=${assignment.idRuta}", it)
                        }.getOrDefault(emptyList())

                        _uiState.value = _uiState.value?.copy(
                            assignedBus = bus,
                            assignedRoute = route,
                            routeStops = stops,
                            currentDriverUid = currentDriver.id
                        )
                    }
                }
            }
        }
    }

    private fun observeTrackingState() {
        viewModelScope.launch {
            observeTrackingStateUseCase().collectLatest { isTracking ->
                _uiState.value = _uiState.value?.copy(isTracking = isTracking)
            }
        }
    }

    private fun observeLocationUpdates() {
        viewModelScope.launch {
            observeLocationUpdatesUseCase().collectLatest { location ->
                _uiState.value = _uiState.value?.copy(lastLocation = location)
            }
        }
    }

    fun startTracking() {
        val bus = _uiState.value?.assignedBus
        val driverUid = _uiState.value?.currentDriverUid
        val routeId = _uiState.value?.assignedRoute?.id.orEmpty()
        bus?.let { b ->
            driverUid?.let { d ->
                viewModelScope.launch {
                    startLocationTrackingUseCase(b.id, d, routeId)
                }
            }
        }
    }

    fun stopTracking() {
        viewModelScope.launch {
            stopLocationTrackingUseCase()
        }
    }

    fun logout() {
        viewModelScope.launch {
            logoutUseCase()
        }
    }
}