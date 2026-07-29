package com.stu.drivermobile.di

import android.content.Context
import androidx.room.Room
import com.stu.drivermobile.data.datasource.local.AppDatabase
import com.stu.drivermobile.data.datasource.local.RouteDao
import com.stu.drivermobile.data.datasource.local.StopDao
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {

    @Provides
    @Singleton
    fun provideAppDatabase(@ApplicationContext context: Context): AppDatabase {
        return Room.databaseBuilder(
            context,
            AppDatabase::class.java,
            "driver_mobile_db"
        ).fallbackToDestructiveMigration(dropAllTables = true).build()
    }

    @Provides
    fun provideRouteDao(database: AppDatabase): RouteDao {
        return database.routeDao()
    }

    @Provides
    fun provideStopDao(database: AppDatabase): StopDao {
        return database.stopDao()
    }
}
