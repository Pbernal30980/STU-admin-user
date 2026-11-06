package com.stu.drivermobile.data.datasource.firestore

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.firestore.FirebaseFirestore
import com.stu.drivermobile.data.model.Driver
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

/**
 * Rol de conductor (decisión 8): custom claim `role == "conductor"`.
 * TRANSICIÓN: si la cuenta aún no tiene claim, se usa Usuarios.Rol ("DRIVER" / "CONDUCTOR").
 */
object DriverRole {
    fun isDriver(claimRole: Any?, firestoreRol: String?): Boolean {
        if (claimRole != null) return claimRole == "conductor"
        val rol = firestoreRol?.trim()?.uppercase() ?: return false
        return rol == "DRIVER" || rol == "CONDUCTOR"
    }
}

class NotDriverAccountException :
    Exception("Esta cuenta no es de conductor. Use la cuenta asignada por el administrador.")

class FirestoreAuthDataSource {

    private val auth = FirebaseAuth.getInstance()
    private val db = FirebaseFirestore.getInstance()

    /** RF-CON-00: inicia sesión y exige el rol de conductor. */
    suspend fun login(email: String, password: String): Driver {
        val result = auth.signInWithEmailAndPassword(email, password).await()
        val user = result.user ?: throw Exception("Login failed")
        val driver = loadDriverOrNull(user)
        if (driver == null) {
            auth.signOut()
            throw NotDriverAccountException()
        }
        return driver
    }

    suspend fun logout() {
        auth.signOut()
    }

    /**
     * Emite el conductor autenticado. Si la sesión restaurada no es de un conductor
     * (por ejemplo, un administrador), se cierra y se emite null.
     */
    fun authStateFlow(): Flow<Driver?> = callbackFlow {
        val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
            val user = firebaseAuth.currentUser
            if (user == null) {
                trySend(null)
                return@AuthStateListener
            }
            launch {
                val driver = runCatching { loadDriverOrNull(user) }.getOrNull()
                if (driver == null) {
                    auth.signOut()
                    trySend(null)
                } else {
                    trySend(driver)
                }
            }
        }
        auth.addAuthStateListener(listener)
        awaitClose { auth.removeAuthStateListener(listener) }
    }

    suspend fun getCurrentUser(): Driver? {
        val user = auth.currentUser ?: return null
        return loadDriverOrNull(user)
    }

    /** Devuelve el perfil si la cuenta es de conductor; null en caso contrario. */
    private suspend fun loadDriverOrNull(user: FirebaseUser): Driver? {
        val claimRole = user.getIdToken(false).await().claims["role"]
        val doc = db.collection("Usuarios").document(user.uid).get().await()
        // Se leen los campos por nombre: las anotaciones @PropertyName en parámetros del
        // constructor de Driver no garantizan el mapeo de "Rol" / "Nombre" / "Correo".
        val rol = doc.getString("Rol")
        if (!DriverRole.isDriver(claimRole, rol)) return null
        return Driver(
            id = user.uid,
            nombre = doc.getString("Nombre") ?: user.displayName ?: "",
            correo = doc.getString("Correo") ?: user.email ?: "",
            rol = rol ?: "DRIVER"
        )
    }
}
