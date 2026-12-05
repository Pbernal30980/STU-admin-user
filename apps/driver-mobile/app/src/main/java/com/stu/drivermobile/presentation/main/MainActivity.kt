package com.stu.drivermobile.presentation.main

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.view.animation.DecelerateInterpolator
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.google.android.material.dialog.MaterialAlertDialogBuilder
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

    /**
     * RF-CON-05: refresca la pantalla cuando el usuario activa o desactiva la ubicación del
     * teléfono mientras la app está visible.
     */
    private val locationProvidersReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            lastState?.let { renderState(it) }
        }
    }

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

    override fun onStart() {
        super.onStart()
        ContextCompat.registerReceiver(
            this,
            locationProvidersReceiver,
            IntentFilter(LocationManager.PROVIDERS_CHANGED_ACTION),
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
        lastState?.let { renderState(it) }
    }

    override fun onStop() {
        unregisterReceiver(locationProvidersReceiver)
        super.onStop()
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
            when {
                !hasLocationPermissions() -> requestLocationPermissions()
                // RF-CON-05: sin servicios de ubicación no se puede iniciar el recorrido.
                !isLocationEnabled() -> showLocationDisabledAlert()
                else -> viewModel.startTracking()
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
            !isLocationEnabled() -> getString(R.string.location_disabled_status)
            state.lastLocation != null -> getString(
                R.string.last_location_time,
                java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.getDefault()).format(state.lastLocation.timestamp)
            )
            else -> getString(R.string.waiting_for_gps)
        }
    }

    private fun updateUiForPermissions() {
        lastState?.let { renderState(it) }
    }

    private fun isLocationEnabled(): Boolean {
        val locationManager = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            ?: return false
        return LocationManagerCompat.isLocationEnabled(locationManager)
    }

    /** RF-CON-05: alerta visual que pide activar la ubicación y lleva a los ajustes del sistema. */
    private fun showLocationDisabledAlert() {
        MaterialAlertDialogBuilder(this)
            .setTitle(R.string.location_disabled_title)
            .setMessage(R.string.location_disabled_message)
            .setPositiveButton(R.string.location_disabled_open_settings) { _, _ ->
                startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
            }
            .setNegativeButton(R.string.location_disabled_cancel, null)
            .show()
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