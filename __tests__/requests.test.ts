import axios from 'axios';
import { NativeModules } from 'react-native';

import { getDeviceHeaders } from '../src/api/deviceHeaders';
import { getVerificationById, getVerificationId } from '../src/store/verifications/sagas/getVerificationSaga';

jest.mock('axios');

const mockedAxios = axios as jest.Mocked<typeof axios>;

const FORM_TOKEN = '7b8a1a740727094ea51b5715b2fcc1c47571';
const VERIFICATION_ID = 'e7f8a9b00727094ea51b5715b2fcc1c47571';
const DEVICE_HEADERS = { 'X-Device-Id': '7b8a1a74-0727-494e-a51b-5715b2fcc1c4' };
const payload = { form_token: FORM_TOKEN };

describe('verification requests', () => {
  beforeEach(() => {
    mockedAxios.get.mockReset().mockResolvedValue({ data: { verification_id: VERIFICATION_ID } });
  });

  it.each([
    ['/forms/verification-status', () => getVerificationId(payload, DEVICE_HEADERS)],
    [`/verifications/${VERIFICATION_ID}`, () => getVerificationById(payload, VERIFICATION_ID, DEVICE_HEADERS)],
  ])('GET %s has the form token and the device headers, and is limited in time', async (path, send) => {
    await send();

    expect(mockedAxios.get.mock.calls).toEqual([[
      `https://api.kycaid.com${path}`,
      { headers: { 'form-token': FORM_TOKEN, ...DEVICE_HEADERS }, timeout: 15000 },
    ]]);
  });

  it('uses api_url of the config', async () => {
    await getVerificationId({ ...payload, api_url: 'https://api.example.com' }, {});

    expect(mockedAxios.get.mock.calls[0][0]).toBe('https://api.example.com/forms/verification-status');
  });

  it.each([{ verification_id: null }, {}, undefined])('fails for a form token without a verification: %p', async (data) => {
    mockedAxios.get.mockResolvedValue({ data });

    await expect(getVerificationId(payload, {})).rejects.toThrow('no verification');
  });
});

describe('getDeviceHeaders', () => {
  const nativeModule = NativeModules.RNSdk;
  let logError: jest.SpyInstance;

  beforeEach(() => {
    logError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    logError.mockRestore();
    NativeModules.RNSdk = nativeModule;
  });

  it('names the device and the SDK version', async () => {
    NativeModules.RNSdk = { getDeviceIdentity: async () => ({ fingerprint: 'ab12', deviceId: 'cd34' }) };

    await expect(getDeviceHeaders()).resolves.toEqual({
      'X-Device-Fingerprint': 'ab12',
      'X-Device-Id': 'cd34',
      'X-Kycaid-Sdk-Version': 'react-native/3.0.0',
    });
    expect(logError).not.toHaveBeenCalled();
  });

  it.each([
    ['is not linked', undefined],
    ['is older than the JavaScript', {}],
    ['fails', { getDeviceIdentity: () => Promise.reject(new Error('no storage')) }],
  ])('sends only the SDK version and logs an error when the native module %s', async (_name, module) => {
    NativeModules.RNSdk = module;

    await expect(getDeviceHeaders()).resolves.toEqual({ 'X-Kycaid-Sdk-Version': 'react-native/3.0.0' });
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
