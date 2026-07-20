package com.stu.drivermobile.data.datasource.firestore

import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import com.stu.drivermobile.data.model.LocationUpdate
import kotlinx.coroutines.tasks.await

class FirestoreLocationDataSource {

    private val db = FirebaseFirestore.getInstance()

    suspend fun sendLocationUpdate(location: LocationUpdate) {
        val docRef = db.collection("ubicaciones_activas").document(location.busId)
        // Use merge to only update location fields
        docRef.set(location, SetOptions.merge()).await()
    }

    suspend fun clearLocation(busId: String) {
        val docRef = db.collection("ubicaciones_activas").document(busId)
        docRef.delete().await()
    }
}