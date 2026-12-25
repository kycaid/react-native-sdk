package com.reactnative.sdk;

import androidx.annotation.NonNull;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.Callback;
import com.facebook.react.bridge.WritableMap;

public class SdkModule extends ReactContextBaseJavaModule {

    private final ReactApplicationContext reactContext;

    public SdkModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    @NonNull
    @Override
    public String getName() {
        return "RNSdk";
    }

    @ReactMethod
    public void sampleMethod(String stringArgument, int numberArgument, Callback callback) {
        // TODO: Implement some actually useful functionality
        callback.invoke("Received numberArgument: " + numberArgument + " stringArgument: " + stringArgument);
    }

    @ReactMethod
    public void getDeviceIdentity(Promise promise) {
        try {
            DeviceIdentity identity = DeviceIdentity.read(reactContext);
            WritableMap result = Arguments.createMap();
            result.putString("fingerprint", identity.fingerprint);
            result.putString("deviceId", identity.deviceId);
            promise.resolve(result);
        } catch (Exception error) {
            promise.reject("device_identity", error);
        }
    }
}
