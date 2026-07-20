package com.stu.drivermobile.presentation.main

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.activity.viewModels
import androidx.fragment.app.Fragment
import androidx.fragment.app.activityViewModels
import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.data.model.Stop
import com.stu.drivermobile.databinding.FragmentMapBinding
import com.stu.drivermobile.util.LocationMapper
import org.maplibre.android.maps.MapView
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MapFragment : Fragment() {

    companion object {
        private const val EMPTY_FEATURE_COLLECTION = "{\"type\":\"FeatureCollection\",\"features\":[]}"
    }

    private var _binding: FragmentMapBinding? = null
    private val binding get() = _binding!!
    private lateinit var mapView: MapView
    private val viewModel: MainViewModel by activityViewModels()
    private var mapLibreMap: org.maplibre.android.maps.MapLibreMap? = null
    private var routeSource: GeoJsonSource? = null
    private var stopsSource: GeoJsonSource? = null
    private var driverSource: GeoJsonSource? = null
    private var latestState: MainViewModel.UiState? = null

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = FragmentMapBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        mapView = binding.mapView
        mapView.onCreate(savedInstanceState)
        mapView.getMapAsync { mapLibreMap ->
            this.mapLibreMap = mapLibreMap
            mapLibreMap.setStyle("asset://maplibre_style.json") { style ->
                setupMapSources(style)
                latestState?.let { renderState(it) }
            }
        }

        observeViewModel()
    }

    private fun setupMapSources(style: org.maplibre.android.maps.Style) {
        // Create route source and layer
        routeSource = GeoJsonSource("route-source", EMPTY_FEATURE_COLLECTION)
        style.addSource(routeSource!!)
        val routeLayer = LineLayer("route-layer", "route-source").apply {
            setProperties(
                PropertyFactory.lineColor("#4B5EFC"),
                PropertyFactory.lineWidth(5.0f),
                PropertyFactory.lineCap("round"),
                PropertyFactory.lineJoin("round"),
                PropertyFactory.lineOpacity(0.8f)
            )
        }
        style.addLayer(routeLayer)

        // Create stops source and layer
        stopsSource = GeoJsonSource("stops-source", EMPTY_FEATURE_COLLECTION)
        style.addSource(stopsSource!!)
        val stopsLayer = SymbolLayer("stops-layer", "stops-source").apply {
            setProperties(
                PropertyFactory.iconImage("marker-15"),
                PropertyFactory.iconSize(1.2f),
                PropertyFactory.textField("{name}"),
                PropertyFactory.textSize(12.0f),
                PropertyFactory.textOffset(arrayOf(0.0f, 1.5f)),
                PropertyFactory.textAnchor("top"),
                PropertyFactory.textColor("#0F172A")
            )
        }
        style.addLayer(stopsLayer)

        // Create driver source and layer (Blue Dot)
        driverSource = GeoJsonSource("driver-source", EMPTY_FEATURE_COLLECTION)
        style.addSource(driverSource!!)
        
        // Background pulse for driver
        val driverPulseLayer = org.maplibre.android.style.layers.CircleLayer("driver-pulse", "driver-source").apply {
            setProperties(
                PropertyFactory.circleColor("#4B5EFC"),
                PropertyFactory.circleRadius(15f),
                PropertyFactory.circleOpacity(0.2f),
                PropertyFactory.circleStrokeColor("#4B5EFC"),
                PropertyFactory.circleStrokeWidth(1f)
            )
        }
        style.addLayer(driverPulseLayer)

        val driverLayer = org.maplibre.android.style.layers.CircleLayer("driver-layer", "driver-source").apply {
            setProperties(
                PropertyFactory.circleColor("#4B5EFC"),
                PropertyFactory.circleRadius(8f),
                PropertyFactory.circleStrokeColor("#FFFFFF"),
                PropertyFactory.circleStrokeWidth(3f)
            )
        }
        style.addLayer(driverLayer)
    }

    private fun observeViewModel() {
        viewModel.uiState.observe(viewLifecycleOwner) { state ->
            latestState = state
            renderState(state)
        }
    }

    private fun renderState(state: MainViewModel.UiState) {
        state.assignedRoute?.let { route ->
            updateRouteOnMap(route)
        }
        state.routeStops.let { stops ->
            updateStopsOnMap(stops)
        }
        state.lastLocation?.let { location ->
            updateDriverLocation(location)
        }
    }

    private fun updateRouteOnMap(route: Route) {
        if (route.camino.isEmpty()) return

        val coordinates = route.camino.mapNotNull { point ->
            if (point.size >= 2) {
                LatLng(point[0], point[1])
            } else {
                null
            }
        }

        if (coordinates.size < 2) return

        mapLibreMap?.let { map ->
            try {
                val geoJson = LocationMapper.routeToGeoJson(coordinates)
                routeSource?.setGeoJson(geoJson)

                // Auto-zoom to route on first load
                if (map.cameraPosition.zoom < 10) {
                    val bounds = LocationMapper.calculateBounds(coordinates)
                    map.animateCamera(
                        org.maplibre.android.camera.CameraUpdateFactory.newLatLngBounds(bounds, 100)
                    )
                }
            } catch (exception: Exception) {
                android.util.Log.e("MapFragment", "Error drawing route on map", exception)
            }
        }
    }

    private fun updateStopsOnMap(stops: List<Stop>) {
        if (stops.isEmpty()) return
        try {
            val geoJson = LocationMapper.stopsToGeoJson(stops)
            stopsSource?.setGeoJson(geoJson)
        } catch (exception: Exception) {
            android.util.Log.e("MapFragment", "Error drawing stops on map", exception)
        }
    }

    private fun updateDriverLocation(location: com.stu.drivermobile.data.model.LocationUpdate) {
        try {
            val geoJson = LocationMapper.locationToGeoJson(location.latitud, location.longitud)
            driverSource?.setGeoJson(geoJson)

            // Center map on driver if tracking is active and zoom is very low (initial center)
            val currentZoom = mapLibreMap?.cameraPosition?.zoom ?: 0.0
            if (currentZoom < 5.0) {
                mapLibreMap?.animateCamera(
                    org.maplibre.android.camera.CameraUpdateFactory.newLatLngZoom(
                        LatLng(location.latitud, location.longitud), 15.0
                    )
                )
            }
        } catch (exception: Exception) {
            android.util.Log.e("MapFragment", "Error updating driver location", exception)
        }
    }

    override fun onStart() {
        super.onStart()
        mapView.onStart()
    }

    override fun onResume() {
        super.onResume()
        mapView.onResume()
    }

    override fun onPause() {
        super.onPause()
        mapView.onPause()
    }

    override fun onStop() {
        super.onStop()
        mapView.onStop()
    }

    override fun onDestroyView() {
        super.onDestroyView()
        mapView.onDestroy()
        _binding = null
    }

    override fun onLowMemory() {
        super.onLowMemory()
        mapView.onLowMemory()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        mapView.onSaveInstanceState(outState)
    }
}