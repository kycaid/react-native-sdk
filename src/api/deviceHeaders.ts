import { NativeModules } from 'react-native';

import { SDK_VERSION } from '../version';

interface DeviceIdentity {
  fingerprint: string;
  deviceId: string;
}

// Names the device and the SDK version in the API requests of the SDK. The form in the WebView sends its own.
export const getDeviceHeaders = async (): Promise<Record<string, string>> => {
  const versionHeader = { 'X-Kycaid-Sdk-Version': `react-native/${SDK_VERSION}` };

  try {
    const { fingerprint, deviceId }: DeviceIdentity = await NativeModules.RNSdk.getDeviceIdentity();

    return {
      'X-Device-Fingerprint': fingerprint,
      'X-Device-Id': deviceId,
      ...versionHeader,
    };
  } catch (error: any) {
    // An app that updated only its JavaScript has an older native module. The API may still answer without the headers.
    console.error(`KYCAID: the native module did not return the device identity (${error?.message}). Rebuild the app after you update the SDK.`);

    return versionHeader;
  }
};
