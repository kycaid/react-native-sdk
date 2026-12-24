import { readFileSync } from 'fs';
import { join } from 'path';

import { SDK_VERSION } from '../src/version';

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');

describe('package files', () => {
  it('sends the published version to the API, in the form the API accepts', () => {
    expect(SDK_VERSION).toBe(JSON.parse(read('package.json')).version);
    expect(`react-native/${SDK_VERSION}`).toMatch(/^(android|ios|react-native)\/[0-9A-Za-z.-]{1,24}$/);
  });

  it('declares the device ID and the use of UserDefaults in the iOS privacy manifest', () => {
    const manifest = read('ios/PrivacyInfo.xcprivacy').replace(/\s+/g, '');

    expect(read('RNSdk.podspec')).toContain('"ios/PrivacyInfo.xcprivacy"');
    expect(manifest).toContain([
      '<key>NSPrivacyCollectedDataType</key><string>NSPrivacyCollectedDataTypeDeviceID</string>',
      '<key>NSPrivacyCollectedDataTypeLinked</key><true/>',
      '<key>NSPrivacyCollectedDataTypeTracking</key><false/>',
      '<key>NSPrivacyCollectedDataTypePurposes</key><array><string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string></array>',
    ].join(''));
    expect(manifest).toContain([
      '<key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategoryUserDefaults</string>',
      '<key>NSPrivacyAccessedAPITypeReasons</key><array><string>CA92.1</string></array>',
    ].join(''));
  });
});
