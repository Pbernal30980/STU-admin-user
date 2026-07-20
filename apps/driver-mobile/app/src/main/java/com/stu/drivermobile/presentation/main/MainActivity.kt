package com.stu.drivermobile.presentation.main

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.View
import android.view.animation.DecelerateInterpolator
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.core.content.ContextCompat
import com.stu.drivermobile.R
import com.stu.drivermobile.databinding.ActivityMainBinding
import com.stu.drivermobile.presentation.login.LoginActivity
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.launch

@AndroidEntryPoint
class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private val viewModel: MainViewModel by viewModels()
    private var lastState: MainViewModel.UiState? = null

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        updateUiForPermissions()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        setupViews()
        observeViewModel()
        updateUiForPermissions()
        setupEntranceAnimations()

        if (!hasLocationPermissions()) {
            requestLocationPermissions()
        }
    }

    private fun setupEntranceAnimations() {
        // Mapa con fundido suave
        val mapView = findViewById<View>(R.id.mapFragment)
        mapView?.alpha = 0f
        mapView?.animate()
            ?.alpha(1f)
            ?.setDuration(800L)
            ?.start()

        // Chip superior deslizando desde arriba
        binding.topChip.alpha = 0f
        binding.topChip.translationY = -40f
        binding.topChip.animate()
            .alpha(1f)
            .translationY(0f)
            .setDuration(500L)
            .setInterpolator(DecelerateInterpolator())
            .setStartDelay(200L)
            .start()

        // Panel inferior deslizando desde abajo
        binding.bottomPanel.alpha = 0f
        binding.bottomPanel.translationY = 100f
        binding.bottomPanel.animate()
            .alpha(1f)
            .translationY(0f)
            .setDuration(600L)
            .setInterpolator(DecelerateInterpolator())
            .setStartDelay(300L)
            .start()
    }

    private fun setupViews() {
        binding.btnStartTracking.setOnClickListener {
            if (hasLocationPermissions()) {
                viewModel.startTracking()
            } else {
                requestLocationPermissions()
            }
        }
        binding.btnStopTracking.setOnClickListener { viewModel.stopTracking() }
        binding.btnLogout.setOnClickListener { logoutAndReturnToLogin() }
    }

    private fun observeViewModel() {
        viewModel.uiState.observe(this) { state ->
            lastState = state
            renderState(state)
        }
    }

    private fun renderState(state: MainViewModel.UiState) {
        binding.tvBusInfo.text = "Bus: ${state.assignedBus?.plate ?: "N/A"}"
        binding.tvRouteInfo.text = "Ruta: ${state.assignedRoute?.nombre ?: "N/A"}"

        if (state.isTracking) {
            binding.tvTrackingStatus.text = "EN RUTA"
            binding.viewTrackingDot.backgroundTintList = android.content.res.ColorStateList.valueOf(getColor(R.color.blue_500))
            binding.btnStartTracking.visibility = android.view.View.GONE
            binding.btnStopTracking.visibility = android.view.View.VISIBLE
        } else {
            binding.tvTrackingStatus.text = "DETENIDO"
            binding.viewTrackingDot.backgroundTintList = android.content.res.ColorStateList.valueOf(getColor(R.color.red_500))
            binding.btnStartTracking.visibility = android.view.View.VISIBLE
            binding.btnStopTracking.visibility = android.view.View.GONE
        }

        binding.btnStartTracking.isEnabled = state.assignedBus != null && hasLocationPermissions()

        binding.tvLastLocation.text = when {
            !hasLocationPermissions() -> "Permiso de ubicación requerido"
            state.lastLocation != null -> "Actualizado: ${state.lastLocation.timestamp}"
            else -> "Waiting for GPS signal..."
        }
    }

    private fun updateUiForPermissions() {
        lastState?.let { renderState(it) }
    }

    private fun hasLocationPermissions(): Boolean {
        val fineGranted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        return fineGranted || coarseGranted
    }

    private fun requestLocationPermissions() {
        val permissions = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION
        )
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.TIRAMISU) {
            permissions.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        permissionLauncher.launch(permissions.toTypedArray())
    }

    private fun logoutAndReturnToLogin() {
        lifecycleScope.launch {
            viewModel.stopTracking()
            viewModel.logout()
            val intent = Intent(this@MainActivity, LoginActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
            }
            startActivity(intent)
            finish()
        }
    }
}