import React from 'react';
import axios from 'axios';
import { Linking } from 'react-native';
import TestRenderer, { act, ReactTestRenderer } from 'react-test-renderer';

jest.mock('axios');

const webviewProps: any[] = [];
jest.mock('react-native-webview', () => {
  const R = require('react');
  return {
    WebView: R.forwardRef((props: any, _ref: any) => {
      webviewProps.push(props);
      return R.createElement('WebView', null);
    }),
  };
});

(global as any).window = (global as any).window || global;

const { KYCAID } = require('../src/App');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const API_TOKEN = 'ff12cd340727094ea51b5715b2fcc1c47571';
const FORM_ID = 'aa12cd340727094ea51b5715b2fcc1c47571';
const VERIFICATION_ID = 'cc12cd340727094ea51b5715b2fcc1c47571';
const FORM_TOKEN = 'dd12cd340727094ea51b5715b2fcc1c47571';
const APPLICANT_ID = 'bb12cd340727094ea51b5715b2fcc1c47571';
const FORM_URL = `https://forms.kycaid.com/${FORM_ID}`;
const RESPONSE_URL = 'https://customer.example.com/kyc/done';

let renderer: ReactTestRenderer | undefined;

const lastProps = () => webviewProps[webviewProps.length - 1];
const verificationRequests = () =>
  mockedAxios.get.mock.calls.filter(([url]) => String(url).includes(`/verifications/${VERIFICATION_ID}`));

const renderSdk = async (verificationCallback = jest.fn(), credentials: object = { api_token: API_TOKEN }) => {
  await act(async () => {
    renderer = TestRenderer.create(
      <KYCAID
        config={{ form_id: FORM_ID, response_url: RESPONSE_URL, ...credentials }}
        verificationCallback={verificationCallback}
      />,
    );
  });

  return verificationCallback;
};

const navigate = (url: string, isTopFrame?: boolean): boolean => lastProps().onShouldStartLoadWithRequest({
  url,
  isTopFrame,
  loading: true,
  title: '',
  canGoBack: false,
  canGoForward: false,
  lockIdentifier: 1,
  navigationType: 'other',
  mainDocumentURL: url,
});

describe('KYCAID WebView navigation and media policy', () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    webviewProps.length = 0;
    mockedAxios.post.mockReset();
    mockedAxios.get.mockReset();
    mockedAxios.post.mockResolvedValue({
      data: { form_id: FORM_ID, form_url: FORM_URL, verification_id: VERIFICATION_ID },
    });
    mockedAxios.get.mockResolvedValue({
      data: { verification_id: VERIFICATION_ID, status: 'completed', verified: true, verifications: {} },
    });
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  });

  afterEach(() => {
    act(() => renderer?.unmount());
    renderer = undefined;
    openURL.mockRestore();
  });

  it('asks the WebView to limit media capture to the host it shows', async () => {
    await renderSdk();

    expect(lastProps().mediaCapturePermissionGrantType).toBe('grantIfSameHostElseDeny');
    expect(typeof lastProps().onShouldStartLoadWithRequest).toBe('function');
    expect(lastProps().source.uri).toBe(`${FORM_URL}?reactNative=1`);
  });

  it('plays the camera preview inline and keeps local files out of reach', async () => {
    await renderSdk();

    expect(lastProps()).toMatchObject({
      allowsInlineMediaPlayback: true,
      mediaPlaybackRequiresUserAction: false,
      allowFileAccess: false,
      allowFileAccessFromFileURLs: false,
      allowUniversalAccessFromFileURLs: false,
    });
  });

  it('loads the form origin in the WebView without opening anything outside', async () => {
    await renderSdk();

    expect(navigate(`${FORM_URL}?reactNative=1`, true)).toBe(true);
    expect(navigate(`${FORM_URL}/documents`)).toBe(true);
    expect(openURL).not.toHaveBeenCalled();
  });

  it('keeps an off-origin navigation out of the WebView and hands it to the system', async () => {
    await renderSdk();

    expect(navigate('https://evil.example/capture', true)).toBe(false);
    expect(navigate('https://forms.kycaid.com@evil.example/')).toBe(false);
    expect(openURL).toHaveBeenNthCalledWith(1, 'https://evil.example/capture');
    expect(openURL).toHaveBeenNthCalledWith(2, 'https://forms.kycaid.com@evil.example/');
  });

  it('blocks script and data navigations without opening them', async () => {
    await renderSdk();

    expect(navigate('javascript:alert(1)', true)).toBe(false);
    expect(navigate('data:text/html,<script>alert(1)</script>', true)).toBe(false);
    expect(openURL).not.toHaveBeenCalled();
  });

  it('fetches the verification once on response_url and does not load the customer page', async () => {
    const verificationCallback = await renderSdk();

    let shouldLoad = true;
    await act(async () => {
      shouldLoad = navigate(RESPONSE_URL, true);
    });
    await act(async () => {
      lastProps().onNavigationStateChange({ url: RESPONSE_URL });
    });

    expect(shouldLoad).toBe(false);
    expect(openURL).not.toHaveBeenCalled();
    expect(verificationRequests()).toHaveLength(1);
    expect(verificationCallback).toHaveBeenCalledWith(
      expect.objectContaining({ verification_id: VERIFICATION_ID }),
    );
  });

  it('still fetches the verification when response_url is only seen through onNavigationStateChange', async () => {
    const verificationCallback = await renderSdk();

    await act(async () => {
      lastProps().onNavigationStateChange({ url: RESPONSE_URL });
    });

    expect(verificationRequests()).toHaveLength(1);
    expect(verificationCallback).toHaveBeenCalled();
  });

  it('fetches the verification when the WebView adds a slash to a response_url without a path', async () => {
    const verificationCallback = await renderSdk(jest.fn(), {
      api_token: API_TOKEN,
      response_url: 'https://customer.example.com',
    });

    await act(async () => {
      lastProps().onNavigationStateChange({ url: 'https://customer.example.com/' });
    });

    expect(verificationRequests()).toHaveLength(1);
    expect(verificationCallback).toHaveBeenCalled();
  });

  it('fetches the verification with the form_token when the SDK was opened with one', async () => {
    const verificationCallback = await renderSdk(jest.fn(), { form_token: FORM_TOKEN, applicant_id: APPLICANT_ID });

    await act(async () => {
      navigate(RESPONSE_URL, true);
    });

    expect(verificationRequests()).toHaveLength(1);
    expect(verificationRequests()[0][1]).toMatchObject({ headers: { 'form-token': FORM_TOKEN } });
    expect(verificationCallback).toHaveBeenCalled();
  });

  it('retries a failed verification request before giving up', async () => {
    mockedAxios.get.mockRejectedValueOnce(new Error('Network Error'));
    const verificationCallback = await renderSdk();

    await act(async () => {
      navigate(RESPONSE_URL, true);
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });

    expect(verificationRequests()).toHaveLength(2);
    expect(verificationCallback).toHaveBeenCalledWith(
      expect.objectContaining({ verification_id: VERIFICATION_ID }),
    );
  });

  it('fetches the verification again on the next response_url after every retry failed', async () => {
    mockedAxios.get.mockRejectedValue(new Error('Network Error'));
    const verificationCallback = await renderSdk();
    verificationCallback.mockClear();

    await act(async () => {
      navigate(RESPONSE_URL, true);
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });

    expect(verificationRequests()).toHaveLength(3);
    expect(verificationCallback).not.toHaveBeenCalled();

    mockedAxios.get.mockResolvedValue({
      data: { verification_id: VERIFICATION_ID, status: 'completed', verified: true, verifications: {} },
    });
    await act(async () => {
      navigate(RESPONSE_URL, true);
    });

    expect(verificationRequests()).toHaveLength(4);
    expect(verificationCallback).toHaveBeenCalledWith(
      expect.objectContaining({ verification_id: VERIFICATION_ID }),
    );
  });

  it('loads response_url in the WebView when every verification request failed', async () => {
    mockedAxios.get.mockImplementation(() => Promise.reject(new Error('Network Error')));
    const verificationCallback = await renderSdk();
    verificationCallback.mockClear();

    await act(async () => {
      expect(navigate(RESPONSE_URL, true)).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });

    expect(verificationRequests()).toHaveLength(3);
    expect(lastProps().source.uri).toBe(RESPONSE_URL);

    await act(async () => {
      expect(navigate(RESPONSE_URL, true)).toBe(true);
      lastProps().onNavigationStateChange({ url: RESPONSE_URL });
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });

    expect(verificationRequests()).toHaveLength(6);
    expect(lastProps().source.uri).toBe(RESPONSE_URL);
    expect(openURL).not.toHaveBeenCalled();
    expect(verificationCallback).not.toHaveBeenCalled();
  });

  it.each(['myapp://done', 'myapp:/done', 'myapp:///done'])(
    'opens the deep link %s through the system when every verification request failed',
    async (responseUrl) => {
      mockedAxios.get.mockImplementation(() => Promise.reject(new Error('Network Error')));
      const verificationCallback = await renderSdk(jest.fn(), { api_token: API_TOKEN, response_url: responseUrl });

      await act(async () => {
        expect(navigate(responseUrl, true)).toBe(false);
        await new Promise((resolve) => setTimeout(resolve, 1200));
      });

      expect(verificationRequests()).toHaveLength(3);
      expect(openURL.mock.calls).toEqual([[responseUrl]]);

      await act(async () => {
        expect(navigate(responseUrl, true)).toBe(false);
        await new Promise((resolve) => setTimeout(resolve, 1200));
      });

      expect(verificationRequests()).toHaveLength(6);
      expect(openURL.mock.calls).toEqual([[responseUrl], [responseUrl]]);
      expect(webviewProps.map(({ source }) => source.uri)).not.toContain(responseUrl);
      expect(verificationCallback).not.toHaveBeenCalled();
    },
  );

  it('reports a deep link response_url through the callback without opening it', async () => {
    const verificationCallback = await renderSdk(jest.fn(), { api_token: API_TOKEN, response_url: 'myapp://done' });

    await act(async () => {
      expect(navigate('myapp://done', true)).toBe(false);
    });

    expect(verificationCallback).toHaveBeenCalledTimes(1);
    expect(openURL).not.toHaveBeenCalled();
  });

  it('does not load the previous form or report its result when the SDK is opened again', async () => {
    const firstCallback = await renderSdk();
    await act(async () => {
      navigate(RESPONSE_URL, true);
    });
    expect(firstCallback).toHaveBeenCalledTimes(1);
    act(() => renderer?.unmount());

    webviewProps.length = 0;
    mockedAxios.post.mockRejectedValue(new Error('Request failed with status code 403'));
    const secondCallback = await renderSdk();

    expect(webviewProps.map(({ source }) => source.uri).filter(Boolean)).toEqual([]);
    expect(secondCallback).not.toHaveBeenCalled();
  });

  it('does not report a verification requested by a closed screen to the next one', async () => {
    let respond: (value: object) => void = () => undefined;
    mockedAxios.get.mockImplementation(() => new Promise((resolve) => { respond = resolve; }));
    await renderSdk();
    await act(async () => {
      navigate(RESPONSE_URL, true);
    });
    act(() => renderer?.unmount());

    const secondCallback = await renderSdk();
    await act(async () => {
      respond({ data: { verification_id: VERIFICATION_ID, status: 'completed', verified: true, verifications: {} } });
    });

    expect(secondCallback).not.toHaveBeenCalled();
  });
});
