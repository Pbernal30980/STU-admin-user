package com.stu.drivermobile.data.datasource.firestore

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DriverRoleTest {

    @Test
    fun `claim conductor permite el acceso`() {
        assertTrue(DriverRole.isDriver("conductor", null))
    }

    @Test
    fun `claim admin no permite el acceso aunque Usuarios diga DRIVER`() {
        assertFalse(DriverRole.isDriver("admin", "DRIVER"))
    }

    @Test
    fun `sin claim se usa Usuarios Rol durante la transicion`() {
        assertTrue(DriverRole.isDriver(null, "DRIVER"))
        assertTrue(DriverRole.isDriver(null, "conductor"))
        assertFalse(DriverRole.isDriver(null, "ADMIN"))
        assertFalse(DriverRole.isDriver(null, null))
        assertFalse(DriverRole.isDriver(null, "USER_DELETE_PENDING"))
    }
}
