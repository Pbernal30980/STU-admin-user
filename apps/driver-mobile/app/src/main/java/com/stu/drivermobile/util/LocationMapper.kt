package com.stu.drivermobile.util

import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.style.sources.GeoJsonSource
import com.stu.drivermobile.data.model.Stop
import org.json.JSONArray
import org.json.JSONObject

object LocationMapper {

    fun routeToGeoJson(coordinates: List<LatLng>): String {
        val json = JSONObject()
        json.put("type", "Feature")
        val geometry = JSONObject()
        geometry.put("type", "LineString")
        val coordsArray = JSONArray()
        coordinates.forEach { latLng ->
            val point = JSONArray()
            point.put(latLng.longitude)
            point.put(latLng.latitude)
            coordsArray.put(point)
        }
        geometry.put("coordinates", coordsArray)
        json.put("geometry", geometry)
        val properties = JSONObject()
        properties.put("name", "Route")
        json.put("properties", properties)
        return json.toString()
    }

    fun stopsToGeoJson(stops: List<Stop>): String {
        val featureCollection = JSONObject()
        featureCollection.put("type", "FeatureCollection")
        val features = JSONArray()
        
        stops.forEach { stop ->
            val feature = JSONObject()
            feature.put("type", "Feature")
            val geometry = JSONObject()
            geometry.put("type", "Point")
            val coords = JSONArray()
            coords.put(stop.longitud)
            coords.put(stop.latitud)
            geometry.put("coordinates", coords)
            feature.put("geometry", geometry)
            
            val properties = JSONObject()
            properties.put("name", stop.nombre)
            properties.put("id", stop.id)
            properties.put("orden", stop.orden)
            feature.put("properties", properties)
            
            features.put(feature)
        }
        featureCollection.put("features", features)
        return featureCollection.toString()
    }

    fun calculateBounds(coordinates: List<LatLng>): LatLngBounds {
        val builder = LatLngBounds.Builder()
        coordinates.forEach { builder.include(it) }
        return builder.build()
    }

    fun locationToGeoJson(lat: Double, lng: Double): String {
        val feature = JSONObject()
        feature.put("type", "Feature")
        val geometry = JSONObject()
        geometry.put("type", "Point")
        val coords = JSONArray()
        coords.put(lng)
        coords.put(lat)
        geometry.put("coordinates", coords)
        feature.put("geometry", geometry)
        return feature.toString()
    }
}