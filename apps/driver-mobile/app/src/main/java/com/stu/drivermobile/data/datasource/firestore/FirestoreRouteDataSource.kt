package com.stu.drivermobile.data.datasource.firestore

import com.google.firebase.Timestamp
import com.google.firebase.firestore.FirebaseFirestore
import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.data.model.Stop
import android.util.Log
import kotlinx.coroutines.tasks.await

class FirestoreRouteDataSource {

    private val db = FirebaseFirestore.getInstance()
    private val tag = "FirestoreRouteDS"

    private fun snapshotToRoute(documentId: String?, data: Map<String, Any?>?): Route? {
        if (data == null) return null

        fun parseCoordinate(value: Any?): Double? {
            return when (value) {
                is Number -> value.toDouble()
                is String -> value.toDoubleOrNull()
                else -> null
            }
        }

        fun parsePath(value: Any?): List<List<Double>> {
            val rawList = value as? List<*> ?: return emptyList()
            return rawList.mapNotNull { point ->
                when (point) {
                    is List<*> -> {
                        val lat = parseCoordinate(point.getOrNull(0)) ?: return@mapNotNull null
                        val lng = parseCoordinate(point.getOrNull(1)) ?: return@mapNotNull null
                        listOf(lat, lng)
                    }
                    is Map<*, *> -> {
                        val lat = parseCoordinate(point["lat"]) ?: return@mapNotNull null
                        val lng = parseCoordinate(point["lng"]) ?: return@mapNotNull null
                        listOf(lat, lng)
                    }
                    else -> null
                }
            }
        }

        fun parseStops(value: Any?): List<String> {
            return (value as? List<*>)?.mapNotNull { it?.toString() } ?: emptyList()
        }

        return Route(
            id = (data["id"] as? String ?: documentId.orEmpty()),
            nombre = data["Nombre"] as? String ?: data["name"] as? String ?: "",
            descripcion = data["Descripcion"] as? String ?: data["description"] as? String ?: "",
            horaInicio = data["HoraInicio"] as? String ?: data["startTime"] as? String ?: "",
            horaFin = data["HoraFin"] as? String ?: data["endTime"] as? String ?: "",
            activa = data["Activa"] as? Boolean ?: data["isActive"] as? Boolean ?: false,
            paradasOrdenadas = parseStops(data["ParadasOrdenadas"] ?: data["stopIdsOrdered"]),
            camino = parsePath(data["Camino"] ?: data["pathCoordinates"]),
            estado = data["Estado"] as? String ?: data["status"] as? String ?: "draft"
        )
    }

    private fun snapshotToStop(documentId: String?, data: Map<String, Any?>?): Stop? {
        if (data == null) return null

        return Stop(
            id = (data["id"] as? String ?: documentId.orEmpty()),
            nombre = data["Nombre"] as? String ?: data["name"] as? String ?: "",
            latitud = (data["Latitud"] as? Number)?.toDouble() ?: (data["latitude"] as? Number)?.toDouble() ?: 0.0,
            longitud = (data["Longitud"] as? Number)?.toDouble() ?: (data["longitude"] as? Number)?.toDouble() ?: 0.0,
            barrioId = data["BarrioId"] as? String ?: data["neighborhoodId"] as? String ?: "",
            orden = (data["Orden"] as? Number)?.toInt() ?: (data["orden"] as? Number)?.toInt() ?: 0,
            tiempoEstimado = (data["TiempoEstimado"] as? Number)?.toInt() ?: (data["timeEstimated"] as? Number)?.toInt() ?: 0,
            routeId = data["routeId"] as? String ?: ""
        )
    }

    suspend fun getRoute(routeId: String): Route? {
        return runCatching {
            val doc = db.collection("Rutas").document(routeId).get().await()
            snapshotToRoute(doc.id, doc.data)
        }.getOrElse {
            Log.e(tag, "Error reading route=$routeId", it)
            null
        }
    }

    suspend fun getStops(stopIds: List<String>): List<Stop> {
        if (stopIds.isEmpty()) return emptyList()
        // Firestore 'in' query supports max 30 items
        val stops = mutableListOf<Stop>()
        stopIds.chunked(30).forEach { chunk ->
            val query = db.collection("Paradas").whereIn("id", chunk)
            val snapshot = runCatching { query.get().await() }.getOrElse {
                Log.e(tag, "Error reading stops chunk for ids=$chunk", it)
                null
            }

            if (snapshot != null) {
                snapshot.documents.forEach { doc ->
                    snapshotToStop(doc.id, doc.data)?.let { stops.add(it) }
                }
            }
        }
        return stops.sortedBy { it.orden }
    }

    suspend fun getAllActiveRoutes(): List<Route> {
        val query = db.collection("Rutas").whereEqualTo("Activa", true)
        val snapshot = query.get().await()
        return snapshot.documents.mapNotNull { snapshotToRoute(it.id, it.data) }
    }
}