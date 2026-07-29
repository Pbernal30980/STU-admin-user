package com.stu.drivermobile.data.datasource.firestore

import com.google.firebase.Timestamp
import com.google.firebase.firestore.FirebaseFirestore
import com.stu.drivermobile.data.model.Assignment
import com.stu.drivermobile.data.model.Bus
import android.util.Log
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.tasks.await
import java.time.Instant

class FirestoreAssignmentDataSource {

    private val db = FirebaseFirestore.getInstance()
    private val tag = "FirestoreAssignmentDS"

    private fun parseDate(value: Any?): java.util.Date? {
        return when (value) {
            is java.util.Date -> value
            is Timestamp -> value.toDate()
            is String -> runCatching { Instant.parse(value) }.getOrNull()?.let { java.util.Date.from(it) }
            else -> null
        }
    }

    private fun parseInt(value: Any?): Int {
        return when (value) {
            is Int -> value
            is Long -> value.toInt()
            is Double -> value.toInt()
            is Number -> value.toInt()
            is String -> value.toIntOrNull() ?: 0
            else -> 0
        }
    }

    private fun snapshotToAssignment(data: Map<String, Any?>?, documentId: String?): Assignment? {
        if (data == null) return null

        return Assignment(
            idConductor = (data["idConductor"] as? String ?: documentId.orEmpty()),
            idRuta = data["idRuta"] as? String ?: "",
            idBus = data["idBus"] as? String ?: "",
            isActive = data["isActive"] as? Boolean ?: true,
            assignedAt = parseDate(data["assignedAt"]),
            updatedAt = parseDate(data["updatedAt"])
        )
    }

    private fun snapshotToBus(data: Map<String, Any?>?, documentId: String?): Bus? {
        if (data == null) return null

        return Bus(
            id = documentId.orEmpty(),
            plate = (data["plate"] as? String) ?: "",
            routeId = (data["routeId"] as? String) ?: "",
            driverId = (data["driverId"] as? String) ?: "",
            isActive = data["isActive"] as? Boolean ?: true,
            capacity = parseInt(data["capacity"]),
            model = (data["model"] as? String) ?: "",
            year = parseInt(data["year"]),
            createdAt = parseDate(data["createdAt"]),
            updatedAt = parseDate(data["updatedAt"])
        )
    }

    suspend fun getAssignment(driverUid: String): Assignment? {
        return runCatching {
            val doc = db.collection("Asignaciones").document(driverUid).get().await()
            snapshotToAssignment(doc.data, doc.id)
        }.getOrElse {
            Log.e(tag, "Error reading assignment for driver=$driverUid", it)
            null
        }
    }

    fun observeAssignment(driverUid: String): Flow<Assignment?> = callbackFlow {
        val registration = db.collection("Asignaciones").document(driverUid)
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    Log.e(tag, "Listener error for assignment driver=$driverUid", error)
                    trySend(null)
                    return@addSnapshotListener
                }
                val assignment = snapshot?.let { snapshotToAssignment(it.data, it.id) }
                trySend(assignment)
            }
        awaitClose { registration.remove() }
    }

    suspend fun getAssignedBus(driverUid: String): Bus? {
        val assignment = getAssignment(driverUid)
        val busId = assignment?.idBus ?: return null
        return runCatching {
            val doc = db.collection("Buses").document(busId).get().await()
            snapshotToBus(doc.data, doc.id)
        }.getOrElse {
            Log.e(tag, "Error reading bus=$busId for driver=$driverUid", it)
            null
        }
    }
}