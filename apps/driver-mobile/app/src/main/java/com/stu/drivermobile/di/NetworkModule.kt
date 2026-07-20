package com.stu.drivermobile.di

import com.stu.drivermobile.BuildConfig
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Named
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object NetworkModule {

    @Provides
    @Singleton
    fun provideFirebaseAuth(): FirebaseAuth = FirebaseAuth.getInstance()

    @Provides
    @Singleton
    fun provideFirestore(
        @Named("useEmulator") useEmulator: Boolean,
        @ApplicationContext context: android.content.Context
    ): FirebaseFirestore {
        val firestore = FirebaseFirestore.getInstance()
        if (useEmulator) {
            // 10.0.2.2 = localhost en emulador Android
            firestore.useEmulator("10.0.2.2", 8080)
            FirebaseAuth.getInstance().useEmulator("10.0.2.2", 9099)
        }
        return firestore
    }

    @Provides
    @Singleton
    @Named("useEmulator")
    fun provideUseEmulatorFlag(): Boolean = BuildConfig.DEBUG
}