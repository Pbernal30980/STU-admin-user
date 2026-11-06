package com.stu.drivermobile.di

import android.content.Context
import com.stu.drivermobile.data.datasource.firestore.*
import com.stu.drivermobile.data.datasource.local.*
import com.stu.drivermobile.data.nmea.NmeaParser
import com.stu.drivermobile.data.repository.*
import com.stu.drivermobile.domain.repository.*
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AppModule {

    @Provides
    @Singleton
    fun provideAuthRepository(authDataSource: FirestoreAuthDataSource): AuthRepository =
        AuthRepositoryImpl(authDataSource)

    @Provides
    @Singleton
    fun provideAssignmentRepository(
        assignmentDataSource: FirestoreAssignmentDataSource,
        routeDataSource: FirestoreRouteDataSource
    ): AssignmentRepository =
        AssignmentRepositoryImpl(assignmentDataSource, routeDataSource)

    @Provides
    @Singleton
    fun provideLocationRepository(
        @ApplicationContext context: Context,
        locationDataSource: FirestoreLocationDataSource,
        nmeaParser: NmeaParser
    ): LocationRepository =
        LocationRepositoryImpl(context, locationDataSource, nmeaParser)

    @Provides
    @Singleton
    fun provideRouteRepository(
        routeDataSource: FirestoreRouteDataSource,
        routeDao: RouteDao,
        stopDao: StopDao
    ): RouteRepository =
        RouteRepositoryImpl(routeDataSource, routeDao, stopDao)

    @Provides
    @Singleton
    fun provideFirestoreAuthDataSource(): FirestoreAuthDataSource =
        FirestoreAuthDataSource()

    @Provides
    @Singleton
    fun provideFirestoreAssignmentDataSource(): FirestoreAssignmentDataSource =
        FirestoreAssignmentDataSource()

    @Provides
    @Singleton
    fun provideFirestoreRouteDataSource(): FirestoreRouteDataSource =
        FirestoreRouteDataSource()

    @Provides
    @Singleton
    fun provideFirestoreLocationDataSource(): FirestoreLocationDataSource =
        FirestoreLocationDataSource()

    @Provides
    @Singleton
    fun provideFirestoreHistoryDataSource(): FirestoreHistoryDataSource =
        FirestoreHistoryDataSource()

    @Provides
    @Singleton
    fun provideNmeaParser(): NmeaParser = NmeaParser()
}