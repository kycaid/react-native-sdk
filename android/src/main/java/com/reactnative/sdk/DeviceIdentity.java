package com.reactnative.sdk;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Settings;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;
import java.util.UUID;

/** Names the device in the API requests of the SDK, for fraud prevention. */
final class DeviceIdentity {

    private static final String PREFERENCES = "com.kycaid.sdk.react-native";
    private static final String KEY_DEVICE_ID = "device_id";
    private static final String FINGERPRINT_PREFIX = "kycaid-sdk:";

    final String fingerprint;
    final String deviceId;

    /** Without a system device identifier the fingerprint comes from the device ID, so it stays the same for the installation. */
    DeviceIdentity(String systemDeviceId, String deviceId) throws NoSuchAlgorithmException {
        boolean hasSystemDeviceId = systemDeviceId != null && !systemDeviceId.trim().isEmpty();

        this.fingerprint = sha256Hex(FINGERPRINT_PREFIX + (hasSystemDeviceId ? systemDeviceId : deviceId));
        this.deviceId = deviceId;
    }

    static DeviceIdentity read(Context context) throws NoSuchAlgorithmException {
        return new DeviceIdentity(readSystemDeviceId(context), readDeviceId(context));
    }

    // Leaves this class only as a hash.
    @SuppressLint("HardwareIds")
    private static String readSystemDeviceId(Context context) {
        try {
            return Settings.Secure.getString(context.getContentResolver(), Settings.Secure.ANDROID_ID);
        } catch (RuntimeException error) {
            return null;
        }
    }

    // Random ID of this installation of the app. Synchronized, so two screens that open together get one ID.
    private static synchronized String readDeviceId(Context context) {
        SharedPreferences preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
        String deviceId = preferences.getString(KEY_DEVICE_ID, null);

        if (deviceId == null) {
            deviceId = UUID.randomUUID().toString();
            preferences.edit().putString(KEY_DEVICE_ID, deviceId).apply();
        }

        return deviceId;
    }

    private static String sha256Hex(String value) throws NoSuchAlgorithmException {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder(digest.length * 2);

        for (byte part : digest) {
            hex.append(String.format(Locale.ROOT, "%02x", part));
        }

        return hex.toString();
    }
}
