package com.stu.drivermobile.data.model

import android.os.Parcelable
import androidx.room.Entity
import androidx.room.Ignore
import androidx.room.PrimaryKey
import com.google.firebase.firestore.PropertyName
import kotlinx.parcelize.Parcelize
import java.util.Date
import kotlin.jvm.JvmSuppressWildcards

@Entity(tableName = "routes")
data class Route(
    @PrimaryKey @PropertyName("id") var id: String = "",
    @PropertyName("Nombre") var nombre: String = "",
    @PropertyName("Descripcion") var descripcion: String = "",
    @PropertyName("HoraInicio") var horaInicio: String = "",
    @PropertyName("HoraFin") var horaFin: String = "",
    @PropertyName("Activa") var activa: Boolean = false,
    @PropertyName("ParadasOrdenadas") var paradasOrdenadas: List<String> = emptyList(),
    @PropertyName("Camino") var camino: List<@JvmSuppressWildcards List<Double>> = emptyList(),
    @PropertyName("Estado") var estado: String = "draft"
) {
    @Ignore @PropertyName("isCached") var isCached: Boolean = false
    @Ignore @PropertyName("cachedAt") var cachedAt: Date? = null
}

@Entity(tableName = "stops")
data class Stop(
    @PrimaryKey @PropertyName("id") var id: String = "",
    @PropertyName("Nombre") var nombre: String = "",
    @PropertyName("Latitud") var latitud: Double = 0.0,
    @PropertyName("Longitud") var longitud: Double = 0.0,
    @PropertyName("BarrioId") var barrioId: String = "",
    @PropertyName("Orden") var orden: Int = 0,
    @PropertyName("TiempoEstimado") var tiempoEstimado: Int = 0,
    @PropertyName("routeId") var routeId: String = ""
)

@Entity(tableName = "assignments")
data class Assignment(
    @PrimaryKey @PropertyName("idConductor") var idConductor: String = "",
    @PropertyName("idRuta") var idRuta: String = "",
    @PropertyName("idBus") var idBus: String = "",
    @PropertyName("isActive") var isActive: Boolean = false,
    @PropertyName("assignedAt") var assignedAt: Date? = null,
    @PropertyName("updatedAt") var updatedAt: Date? = null
) {
    val driverUid: String get() = idConductor
}

@Entity(tableName = "buses")
data class Bus(
    @PrimaryKey @PropertyName("id") var id: String = "",
    @PropertyName("plate") var plate: String = "",
    @PropertyName("routeId") var routeId: String = "",
    @PropertyName("driverId") var driverId: String = "",
    @PropertyName("isActive") var isActive: Boolean = true,
    @PropertyName("capacity") var capacity: Int = 0,
    @PropertyName("model") var model: String = "",
    @PropertyName("year") var year: Int = 0,
    @PropertyName("createdAt") var createdAt: Date? = null,
    @PropertyName("updatedAt") var updatedAt: Date? = null
)

data class Driver(
    @PropertyName("id") val id: String = "",
    @PropertyName("Nombre") val nombre: String = "",
    @PropertyName("Correo") val correo: String = "",
    @PropertyName("Rol") val rol: String = "",
    @PropertyName("status") val status: String = "ACTIVE",
    @PropertyName("telefono") val telefono: String = "",
    @PropertyName("licencia") val licencia: String = "",
    @PropertyName("fechaCreacion") val fechaCreacion: Date? = null,
    @PropertyName("fechaActualizacion") val fechaActualizacion: Date? = null
) {
    val isDriver: Boolean get() = rol == "DRIVER"
    val isAdmin: Boolean get() = rol == "ADMIN"
}

@Parcelize
data class LocationUpdate(
    @PropertyName("latitud") val latitud: Double = 0.0,
    @PropertyName("longitud") val longitud: Double = 0.0,
    @PropertyName("timestamp") val timestamp: Date = Date(),
    @PropertyName("speed") val speed: Double = 0.0,
    @PropertyName("bearing") val bearing: Double = 0.0,
    @PropertyName("accuracy") val accuracy: Double = 0.0,
    @PropertyName("altitude") val altitude: Double = 0.0,
    @PropertyName("source") val source: String = "gps",
    @PropertyName("busId") val busId: String = "",
    @PropertyName("driverId") val driverId: String = ""
) : Parcelable {
    constructor(lat: Double, lng: Double, ts: Date, busId: String, driverId: String) :
        this(latitud = lat, longitud = lng, timestamp = ts, busId = busId, driverId = driverId)

    fun toMap(): Map<String, Any> = mapOf(
        "latitud" to latitud,
        "longitud" to longitud,
        "timestamp" to timestamp,
        "speed" to speed,
        "bearing" to bearing,
        "accuracy" to accuracy,
        "altitude" to altitude,
        "source" to source,
        "busId" to busId,
        "driverId" to driverId
    )
}

data class NmeaData(
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val altitude: Double = 0.0,
    val speed: Double = 0.0,
    val bearing: Double = 0.0,
    val accuracy: Double = 0.0,
    val hdop: Double = 0.0,
    val fixQuality: Int = 0,
    val satellites: Int = 0,
    val timestamp: Date = Date(),
    val isValid: Boolean = false
)