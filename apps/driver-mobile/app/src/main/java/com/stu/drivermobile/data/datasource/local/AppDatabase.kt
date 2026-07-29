package com.stu.drivermobile.data.datasource.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverters
import com.stu.drivermobile.data.model.Assignment
import com.stu.drivermobile.data.model.Bus
import com.stu.drivermobile.data.model.Route
import com.stu.drivermobile.data.model.Stop

@Database(
    entities = [Route::class, Stop::class, Assignment::class, Bus::class],
    version = 1,
    exportSchema = true
)
@TypeConverters(Converters::class)
abstract class AppDatabase : RoomDatabase() {

    abstract fun routeDao(): RouteDao
    abstract fun stopDao(): StopDao
    abstract fun assignmentDao(): AssignmentDao
    abstract fun busDao(): BusDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getDatabase(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                val instance = Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "driver_mobile_db"
                ).fallbackToDestructiveMigration(dropAllTables = true).build()
                INSTANCE = instance
                instance
            }
        }
    }
}