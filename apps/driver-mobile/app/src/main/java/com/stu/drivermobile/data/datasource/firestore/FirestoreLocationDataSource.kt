package com.stu.drivermobile.data.datasource.firestore

import android.util.Log
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import com.stu.drivermobile.data.model.LocationUpdate

class FirestoreLocationDataSource {

    private companion object {
        const val TAG = "FirestoreLocationDS"
    }

    private val db = FirebaseFirestore.getInstance()

    /**
     * Encola la escritura sin esperar la confirmación del servidor. Sin conexión, la caché
     * offline de Firestore conserva la escritura y la sincroniza al reconectar; esperar el
     * ack (.await()) bloquearía la corrutina indefinidamente mientras no haya red.
     */
    fun sendLocationUpdate(location: LocationUpdate) {
        val docRef = db.collection("ubicaciones_activas").document(location.busId)
        // Se envía un mapa explícito: serializar el objeto Parcelable agrega el campo
        // "stability" (Parcelable.getStability(), Android 12+), que las reglas rechazan.
        docRef.set(location.toMap(), SetOptions.merge())
            .addOnFailureListener { error ->
                Log.e(TAG, "Error escribiendo ubicación del bus ${location.busId}", error)
            }
    }

    /**
     * Retira la ubicación activa al terminar el recorrido. Se llama desde el servicio después
     * de detener las actualizaciones, de modo que el borrado queda en cola detrás de la última
     * escritura y el documento no reaparece.
     */
    fun clearLocation(busId: String) {
        db.collection("ubicaciones_activas").document(busId).delete()
            .addOnFailureListener { error ->
                Log.e(TAG, "Error retirando la ubicación activa del bus $busId", error)
            }
    }
}