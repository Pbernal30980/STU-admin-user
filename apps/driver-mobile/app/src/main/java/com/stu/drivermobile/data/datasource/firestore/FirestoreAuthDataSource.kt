package com.stu.drivermobile.data.datasource.firestore

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.stu.drivermobile.data.model.Driver
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.tasks.await

class FirestoreAuthDataSource {

    private val auth = FirebaseAuth.getInstance()
    private val db = FirebaseFirestore.getInstance()

    suspend fun login(email: String, password: String): Driver {
        val result = auth.signInWithEmailAndPassword(email, password).await()
        val uid = result.user?.uid ?: throw Exception("Login failed")
        val doc = db.collection("Usuarios").document(uid).get().await()
        return doc.toObject(Driver::class.java)?.copy(id = uid) ?: throw Exception("User not found")
    }

    suspend fun logout() {
        auth.signOut()
    }

    fun authStateFlow(): Flow<Driver?> = callbackFlow {
        val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
            val user = firebaseAuth.currentUser
            if (user != null) {
                trySend(Driver(
                    id = user.uid,
                    correo = user.email ?: "",
                    nombre = user.displayName ?: ""
                ))
            } else {
                trySend(null)
            }
        }
        auth.addAuthStateListener(listener)
        awaitClose { auth.removeAuthStateListener(listener) }
    }

    suspend fun getCurrentUser(): Driver? {
        val user = auth.currentUser
        if (user != null) {
            val doc = db.collection("Usuarios").document(user.uid).get().await()
            return doc.toObject(Driver::class.java)?.copy(id = user.uid)
        }
        return null
    }
}