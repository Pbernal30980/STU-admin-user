package com.stu.drivermobile

import android.app.Application
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import dagger.hilt.android.HiltAndroidApp
import org.maplibre.android.MapLibre

@HiltAndroidApp
class DriverApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.USE_FIREBASE_EMULATOR) {
            // Solo al compilar con -PstuUseEmulator=true (pruebas de simulación).
            // Se configura aquí, antes de cualquier uso, para que Auth y Firestore apunten
            // al mismo entorno (10.0.2.2 = localhost del equipo desde el emulador Android).
            FirebaseFirestore.getInstance().useEmulator("10.0.2.2", 8080)
            FirebaseAuth.getInstance().useEmulator("10.0.2.2", 9099)
        }
        MapLibre.getInstance(this)
    }
}