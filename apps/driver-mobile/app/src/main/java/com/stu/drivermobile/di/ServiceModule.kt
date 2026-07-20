package com.stu.drivermobile.di

import android.content.Context
import com.stu.drivermobile.service.FusedLocationProvider
import com.stu.drivermobile.service.NmeaListener
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object ServiceModule {

    @Provides
    @Singleton
    fun provideNmeaListener(@ApplicationContext context: Context): NmeaListener =
        NmeaListener(context)

    @Provides
    @Singleton
    fun provideFusedLocationProvider(@ApplicationContext context: Context): FusedLocationProvider =
        FusedLocationProvider(context)
}