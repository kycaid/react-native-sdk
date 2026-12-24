package com.reactnative.sdk;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

// The hashes are the examples of the requirements (DEV-8240, SCEN-1 and SCEN-5).
public class DeviceIdentityTest {

    private static final String DEVICE_ID = "7b8a1a74-0727-494e-a51b-5715b2fcc1c4";

    @Test
    public void hashesTheSystemDeviceIdentifier() throws Exception {
        DeviceIdentity identity = new DeviceIdentity("a3f2c19d8e4b7051", DEVICE_ID);

        assertEquals("436b0e173ba430be932394ddcbd3bd95eeea18b20c9c3bae207aa9506da527ff", identity.fingerprint);
        assertEquals(DEVICE_ID, identity.deviceId);
    }

    @Test
    public void hashesTheDeviceIdWithoutASystemDeviceIdentifier() throws Exception {
        String expected = "046663e39e8824ad344fd27650af5e424084d21b8fcb5dfda7a08490d422be6d";

        assertEquals(expected, new DeviceIdentity(null, DEVICE_ID).fingerprint);
        assertEquals(expected, new DeviceIdentity(" ", DEVICE_ID).fingerprint);
    }
}
