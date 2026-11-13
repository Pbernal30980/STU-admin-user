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
     * Se invoca (en el hilo principal) cuando el servidor responde una escritura de ubicación:
     * `true` si la confirmó, `false` si la rechazó. Lo usa el servicio para detectar atascos.
     */
    var onWriteSettled: ((confirmed: Boolean) -> Unit)? = null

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
            .addOnSuccessListener { onWriteSettled?.invoke(true) }
            .addOnFailureListener { error ->
                Log.e(TAG, "Error escribiendo ubicación del bus ${location.busId}", error)
                onWriteSettled?.invoke(false)
            }
    }

    /**
     * Cierra y vuelve a abrir la conexión de Firestore. Las escrituras en cola no se pierden:
     * se reenvían por la conexión nueva. Corrige el caso de una conexión "medio abierta" que
     * el SDK no detecta por sí mismo (ver DeliveryWatchdog).
     */
    fun forceReconnect(reason: String) {
        Log.w(TAG, "Reconectando Firestore: $reason")
        db.disableNetwork()
            .continueWithTask { db.enableNetwork() }
            .addOnFailureListener { error -> Log.e(TAG, "Error al reconectar Firestore", error) }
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