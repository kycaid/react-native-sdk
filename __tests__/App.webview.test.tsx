import React from 'react';
import axios from 'axios';
import { Linking, NativeModules, Platform } from 'react-native';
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
const VERIFICATION_ID = 'cc12cd340727094ea51b5715b2fcc1c47571';
const FORM_TOKEN = 'dd12cd340727094ea51b5715b2fcc1c47571';
const FORM_URL = `https://forms.kycaid.com/${FORM_TOKEN}`;
const RESPONSE_URL = 'https://customer.example.com/kyc/done';
const VERIFICATION = { verification_id: VERIFICATION_ID, status: 'completed', verified: true, verifications: {} };
const DEVICE = {
  fingerprint: '436b0e173ba430be932394ddcbd3bd95eeea18b20c9c3bae207aa9506da527ff',
  deviceId: '7b8a1a74-0727-494e-a51b-5715b2fcc1c4',
};

let renderer: ReactTestRenderer | undefined;

const lastProps = () => webviewProps[webviewProps.length - 1];
const verificationRequests = () =>
  mockedAxios.get.mock.calls.filter(([url]) => String(url).includes(`/verifications/${VERIFICATION_ID}`));

const statusRequests = () =>
  mockedAxios.get.mock.calls.filter(([url]) => String(url).endsWith('/forms/verification-status'));

const succeed = (data: object) => () => Promise.resolve({ data });
const fail = () => Promise.reject(new Error('Network Error'));

const answerRequests = ({
  status = succeed({ verification_id: VERIFICATION_ID }),
  verification = succeed(VERIFICATION),
}: { status?: () => Promise<any>; verification?: () => Promise<any> } = {}) => {
  mockedAxios.get.mockImplementation((url) =>
    String(url).endsWith('/forms/verification-status') ? status() : verification());
};

const sdk = (config: object, verificationCallback?: jest.Mock) => (
  <KYCAID
    config={{ form_url: FORM_URL, form_token: FORM_TOKEN, response_url: RESPONSE_URL, ...config }}
    verificationCallback={verificationCallback}
  />
);

const renderSdk = async (verificationCallback = jest.fn(), config: object = {}) => {
  await act(async () => {
    renderer = TestRenderer.create(sdk(config, verificationCallback));
  });

  return verificationCallback;
};

const navigate = (url: string, isTopFrame?: boolean, event: object = {}): boolean => lastProps().onShouldStartLoadWithRequest({
  url,
  isTopFrame,
  loading: true,
  title: '',
  canGoBack: false,
  canGoForward: false,
  lockIdentifier: 1,
  navigationType: 'other',
  mainDocumentURL: url,
  ...event,
});

const finishLoad = (url = `${FORM_URL}?reactNative=1`) => lastProps().onLoadEnd?.({ nativeEvent: { url } });
const commitLoad = (url = `${FORM_URL}?reactNative=1`) => lastProps().onLoadStart?.({ nativeEvent: { url } });
const showPage = (url?: string) => {
  commitLoad(url);
  finishLoad(url);
};

describe('KYCAID WebView navigation and media policy', () => {
  const platform = Platform.OS;
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    webviewProps.length = 0;
    mockedAxios.post.mockReset();
    mockedAxios.get.mockReset();
    answerRequests();
    NativeModules.RNSdk = { getDeviceIdentity: jest.fn().mockResolvedValue(DEVICE) };
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  });

  afterEach(() => {
    act(() => renderer?.unmount());
    renderer = undefined;
    openURL.mockRestore();
    Platform.OS = platform;
  });

  it('asks the WebView to limit media capture to the host it shows', async () => {
    await renderSdk();

    expect(lastProps().mediaCapturePermissionGrantType).toBe('grantIfSameHostElseDeny');
    expect(typeof lastProps().onShouldStartLoadWithRequest).toBe('function');
    expect(lastProps().source.uri).toBe(`${FORM_URL}?reactNative=1`);
  });

  it.each([
    [`${FORM_URL}/?lang=uk`, undefined, `${FORM_URL}/?lang=uk&reactNative=1`],
    [`${FORM_URL}/?lang=uk`, 'en', `${FORM_URL}/?lang=uk&reactNative=1&lang=en`],
  ])('keeps the query of form_url %s with the language %s', async (formUrl, language, expected) => {
    await renderSdk(jest.fn(), { form_url: formUrl, language });

    expect(lastProps().source.uri).toBe(expected);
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
    finishLoad();

    expect(navigate('https://evil.example/capture', true)).toBe(false);
    expect(navigate('https://forms.kycaid.com@evil.example/')).toBe(false);
    expect(openURL).toHaveBeenNthCalledWith(1, 'https://evil.example/capture');
    expect(openURL).toHaveBeenNthCalledWith(2, 'https://forms.kycaid.com@evil.example/');
  });

  describe('when the form host redirects before the form loads', () => {
    const MOVED_URL = 'https://kyc.customer.example/form/1';

    it.each(['ios', 'android'] as const)('follows the redirect inside the WebView on %s', async (os) => {
      Platform.OS = os;
      await renderSdk();

      expect(navigate('https://hop.customer.example/form', true)).toBe(true);
      expect(navigate(MOVED_URL, true)).toBe(true);
      commitLoad(MOVED_URL);
      finishLoad(MOVED_URL);

      expect(navigate('https://kyc.customer.example/form/2', true)).toBe(true);
      expect(openURL).not.toHaveBeenCalled();

      expect(navigate('https://hop.customer.example/form', true)).toBe(false);
      expect(navigate('https://evil.example/', true)).toBe(false);
      expect(openURL.mock.calls).toEqual([['https://hop.customer.example/form'], ['https://evil.example/']]);
    });

    it('stops following redirects on Android as soon as the page is shown', async () => {
      Platform.OS = 'android';
      await renderSdk();
      commitLoad();

      expect(navigate('https://evil.example/', true)).toBe(false);
      expect(openURL).toHaveBeenCalledWith('https://evil.example/');
    });

    it('keeps following on iOS while load start events come for each redirect', async () => {
      Platform.OS = 'ios';
      await renderSdk();
      commitLoad();

      expect(navigate(MOVED_URL, true)).toBe(true);
    });

    it.each([
      ['a link tapped', { navigationType: 'click', title: 'Verification' }],
      ['a link tapped on a page without a title', { navigationType: 'click' }],
      ['a window opened by a button', { title: 'Verification' }],
    ])('sends %s to the system on iOS before the visible form has finished loading', async (_name, event) => {
      Platform.OS = 'ios';
      await renderSdk();
      expect(navigate(`${FORM_URL}?reactNative=1`, true)).toBe(true);
      commitLoad();

      expect(navigate('https://policy.example/privacy', true, event)).toBe(false);
      expect(openURL.mock.calls).toEqual([['https://policy.example/privacy']]);

      expect(navigate(`${FORM_URL}/documents`, true, { title: 'Verification' })).toBe(true);
    });

    it('follows the redirect on Android whatever title the WebView reports', async () => {
      Platform.OS = 'android';
      await renderSdk();

      expect(navigate(MOVED_URL, true, { title: 'forms.kycaid.com' })).toBe(true);
    });

    it('ignores a blank page before the form', async () => {
      await renderSdk();
      finishLoad('about:blank');
      finishLoad('');

      expect(navigate(MOVED_URL, true)).toBe(true);
    });

    it('does not follow a redirect from https to http', async () => {
      await renderSdk();

      expect(navigate('http://kyc.customer.example/form/1', true)).toBe(false);
    });

    it('still completes on response_url', async () => {
      const verificationCallback = await renderSdk();

      await act(async () => {
        expect(navigate(RESPONSE_URL, true)).toBe(false);
      });

      expect(verificationCallback).toHaveBeenCalledTimes(1);
    });
  });

  it.each(['tel:+380000000000', 'intent://scan/#Intent;scheme=zxing;end', 'market://details?id=app'])(
    'does not open %s on Android, where an iframe looks like the page itself',
    async (url) => {
      Platform.OS = 'android';
      await renderSdk();
      commitLoad();

      expect(navigate(url, true)).toBe(false);
      expect(openURL).not.toHaveBeenCalled();
    },
  );

  it('completes on a deep link response_url on Android', async () => {
    Platform.OS = 'android';
    const verificationCallback = await renderSdk(jest.fn(), { response_url: 'myapp://done' });
    commitLoad();

    await act(async () => {
      expect(navigate('myapp://done', true)).toBe(false);
    });

    expect(verificationCallback).toHaveBeenCalledTimes(1);
  });

  it('opens an app link of the page through the system on iOS', async () => {
    Platform.OS = 'ios';
    await renderSdk();
    finishLoad();

    expect(navigate('tel:+380000000000', true)).toBe(false);
    expect(openURL).toHaveBeenCalledWith('tel:+380000000000');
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
    const verificationCallback = await renderSdk(jest.fn(), { response_url: 'https://customer.example.com' });

    await act(async () => {
      lastProps().onNavigationStateChange({ url: 'https://customer.example.com/' });
    });

    expect(verificationRequests()).toHaveLength(1);
    expect(verificationCallback).toHaveBeenCalled();
  });

  it('finds the verification of the form token and fetches it with the device headers', async () => {
    const verificationCallback = await renderSdk();
    const headers = {
      'form-token': FORM_TOKEN,
      'X-Device-Fingerprint': DEVICE.fingerprint,
      'X-Device-Id': DEVICE.deviceId,
      'X-Kycaid-Sdk-Version': 'react-native/3.0.0',
    };

    expect(mockedAxios.get).not.toHaveBeenCalled();

    await act(async () => {
      navigate(RESPONSE_URL, true);
    });

    expect(mockedAxios.get.mock.calls.map(([url, options]) => [url, options?.headers])).toEqual([
      ['https://api.kycaid.com/forms/verification-status', headers],
      [`https://api.kycaid.com/verifications/${VERIFICATION_ID}`, headers],
    ]);
    expect(verificationCallback).toHaveBeenCalledTimes(1);
    expect(verificationCallback).toHaveBeenCalledWith(VERIFICATION);
  });

  it.each([
    ['has no verification', succeed({ verification_id: null })],
    ['answers with an error', fail],
  ])('asks 3 times for the verification and does not call back when the form token %s', async (_name, status) => {
    answerRequests({ status });
    const verificationCallback = await renderSdk();

    await act(async () => {
      navigate(RESPONSE_URL, true);
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });

    expect(statusRequests()).toHaveLength(3);
    expect(lastProps().source.uri).toBe(RESPONSE_URL);

    answerRequests();
    await act(async () => {
      expect(navigate(RESPONSE_URL, true)).toBe(true);
      lastProps().onNavigationStateChange({ url: RESPONSE_URL });
    });

    expect(statusRequests()).toHaveLength(3);
    expect(verificationRequests()).toHaveLength(0);
    expect(verificationCallback).not.toHaveBeenCalled();
  });

  it('calls back when the form token gets its verification on a later attempt', async () => {
    const status = jest.fn(succeed({ verification_id: VERIFICATION_ID })).mockImplementationOnce(succeed({ verification_id: null }));
    answerRequests({ status });
    const verificationCallback = await renderSdk();

    await act(async () => {
      navigate(RESPONSE_URL, true);
      await new Promise((resolve) => setTimeout(resolve, 700));
    });

    expect(statusRequests()).toHaveLength(2);
    expect(verificationCallback).toHaveBeenCalledTimes(1);
  });

  it('retries a failed verification request before giving up', async () => {
    answerRequests({ verification: jest.fn(succeed(VERIFICATION)).mockImplementationOnce(fail) });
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

  it('fetches the verification again on the next deep link after every retry failed', async () => {
    answerRequests({ verification: fail });
    const verificationCallback = await renderSdk(jest.fn(), { response_url: 'myapp://done' });

    await act(async () => {
      navigate('myapp://done', true);
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });

    expect(verificationRequests()).toHaveLength(3);
    expect(verificationCallback).not.toHaveBeenCalled();

    answerRequests();
    await act(async () => {
      navigate('myapp://done', true);
    });

    expect(verificationRequests()).toHaveLength(4);
    expect(verificationCallback).toHaveBeenCalledWith(
      expect.objectContaining({ verification_id: VERIFICATION_ID }),
    );
  });

  it('loads response_url in the WebView when every verification request failed', async () => {
    answerRequests({ verification: fail });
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

    expect(verificationRequests()).toHaveLength(3);
    expect(lastProps().source.uri).toBe(RESPONSE_URL);
    expect(openURL).not.toHaveBeenCalled();
    expect(verificationCallback).not.toHaveBeenCalled();
  });

  it.each(['myapp://done', 'myapp:/done', 'myapp:///done'])(
    'opens the deep link %s through the system when every verification request failed',
    async (responseUrl) => {
      answerRequests({ verification: fail });
      const verificationCallback = await renderSdk(jest.fn(), { response_url: responseUrl });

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
    const verificationCallback = await renderSdk(jest.fn(), { response_url: 'myapp://done' });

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
    const secondUrl = 'https://forms.kycaid.com/ee12cd340727094ea51b5715b2fcc1c47571';
    const secondCallback = await renderSdk(jest.fn(), { form_url: secondUrl });

    expect(new Set(webviewProps.map(({ source }) => source.uri))).toEqual(new Set([`${secondUrl}?reactNative=1`]));
    expect(secondCallback).not.toHaveBeenCalled();
  });

  it('does not report a verification requested by a closed screen to the next one', async () => {
    let respond: (value: object) => void = () => undefined;
    answerRequests({ verification: () => new Promise((resolve) => { respond = resolve; }) });
    await renderSdk();
    await act(async () => {
      navigate(RESPONSE_URL, true);
    });
    act(() => renderer?.unmount());

    const secondCallback = await renderSdk();
    await act(async () => {
      respond({ data: VERIFICATION });
    });

    expect(secondCallback).not.toHaveBeenCalled();
  });

  describe('when the applicant starts a new attempt in the form', () => {
    const NEXT_FORM_TOKEN = 'ab12cd340727094ea51b5715b2fcc1c47571';
    const NEXT_FORM_URL = `https://forms.kycaid.com/${NEXT_FORM_TOKEN}`;
    const NEXT_VERIFICATION = { ...VERIFICATION, verification_id: 'ba12cd340727094ea51b5715b2fcc1c47571' };

    const formTokens = () => mockedAxios.get.mock.calls.map(([, options]) => options?.headers?.['form-token']);

    const answerByFormToken = (first: () => Promise<any> = succeed(VERIFICATION)) => {
      mockedAxios.get.mockImplementation((url, options) => {
        const isNext = options?.headers?.['form-token'] === NEXT_FORM_TOKEN;

        if (String(url).endsWith('/forms/verification-status')) {
          return succeed({ verification_id: (isNext ? NEXT_VERIFICATION : VERIFICATION).verification_id })();
        }

        return isNext ? succeed(NEXT_VERIFICATION)() : first();
      });
    };

    const open = async (url: string, isTopFrame?: boolean) => {
      let shouldLoad = true;
      await act(async () => {
        shouldLoad = navigate(url, isTopFrame);
      });

      return shouldLoad;
    };

    const navigateInAct = (url: string, isTopFrame?: boolean, event?: object) => {
      let shouldLoad = true;
      act(() => {
        shouldLoad = navigate(url, isTopFrame, event);
      });

      return shouldLoad;
    };

    beforeEach(() => answerByFormToken());

    it.each([['ios', true], ['android', undefined]] as const)(
      'opens it with the parameters of the SDK and returns its verification on %s', async (os, isTopFrame) => {
        Platform.OS = os;
        const verificationCallback = await renderSdk(jest.fn(), { language: 'uk' });
        act(() => showPage());

        expect(await open(NEXT_FORM_URL, isTopFrame)).toBe(false);
        expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1`);
        expect(await open(lastProps().source.uri, isTopFrame)).toBe(true);
        await open(RESPONSE_URL, isTopFrame);

        expect(openURL).not.toHaveBeenCalled();
        expect(formTokens()).toEqual([NEXT_FORM_TOKEN, NEXT_FORM_TOKEN]);
        expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
      });

    it('returns both verifications when the first attempt has opened response_url too', async () => {
      const verificationCallback = await renderSdk();
      act(() => finishLoad());

      await open(RESPONSE_URL, true);
      await open(NEXT_FORM_URL, true);
      await open(RESPONSE_URL, true);

      expect(verificationCallback.mock.calls).toEqual([[VERIFICATION], [NEXT_VERIFICATION]]);
    });

    it('follows an old form URL that redirects to the newer attempt', async () => {
      const verificationCallback = await renderSdk();

      expect(await open(NEXT_FORM_URL, true)).toBe(false);
      await open(RESPONSE_URL, true);

      expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1`);
      expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
    });

    it('adds the language when the new attempt is on another host than the form on the screen', async () => {
      await renderSdk(jest.fn(), { language: 'uk' });
      await open(`https://kyc.example.org/${FORM_TOKEN}`, true);
      act(() => finishLoad(`https://kyc.example.org/${FORM_TOKEN}`));
      await open(NEXT_FORM_URL, true);

      expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1&lang=uk`);
    });

    it.each([['ios', true], ['android', undefined]] as const)(
      'opens it on the host of form_url after an old form URL led to another host on %s', async (os, isTopFrame) => {
        Platform.OS = os;
        const verificationCallback = await renderSdk();
        await open(`https://forms2.example.com/${'ef'.repeat(18)}`, isTopFrame);
        act(() => showPage(lastProps().source.uri));

        expect(await open(NEXT_FORM_URL, isTopFrame)).toBe(false);
        await open(RESPONSE_URL, isTopFrame);

        expect(openURL).not.toHaveBeenCalled();
        expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1`);
        expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
      });

    it.each([['ios', true], ['android', undefined]] as const)(
      'follows a redirect of its form URL while the title of the previous page is still there on %s',
      async (os, isTopFrame) => {
        Platform.OS = os;
        await renderSdk();
        act(() => showPage());
        const event = { title: 'Verification' };

        expect(navigateInAct(NEXT_FORM_URL, isTopFrame, event)).toBe(false);
        expect(navigateInAct(`https://kyc.example.org/${NEXT_FORM_TOKEN}`, isTopFrame, event)).toBe(true);
        expect(openURL).not.toHaveBeenCalled();

        act(() => showPage(`https://kyc.example.org/${NEXT_FORM_TOKEN}`));
        expect(navigateInAct('https://bank.example.com/login', isTopFrame, event)).toBe(false);
        expect(openURL).toHaveBeenCalledWith('https://bank.example.com/login');
      });

    it('opens a page of another host in the browser when the new attempt is shown but not reported yet', async () => {
      await renderSdk();
      act(() => finishLoad());
      const event = { title: 'Verification' };

      expect(navigateInAct(NEXT_FORM_URL, true, event)).toBe(false);
      expect(navigateInAct('https://bank.example.com/login', true, event)).toBe(false);
      expect(openURL).toHaveBeenCalledWith('https://bank.example.com/login');
      await open(RESPONSE_URL, true);
      expect(formTokens()).toEqual([NEXT_FORM_TOKEN, NEXT_FORM_TOKEN]);
    });

    it('keeps the language when an old form URL goes through several newer attempts on Android', async () => {
      Platform.OS = 'android';
      await renderSdk(jest.fn(), { language: 'uk' });
      const middleUrl = `https://forms.kycaid.com/${'ef'.repeat(18)}`;

      await open(middleUrl);
      // Without an answer in time, Android shows the page that the SDK opens itself.
      act(() => showPage(middleUrl));
      await open(NEXT_FORM_URL);

      expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1&lang=uk`);
    });

    it.each([
      ['the same host', NEXT_FORM_URL],
      ['another host', `https://forms2.example.com/${NEXT_FORM_TOKEN}`],
    ])('opens it on %s when the app passes the language during the first load on Android', async (_name, nextFormUrl) => {
      Platform.OS = 'android';
      await renderSdk();
      await act(async () => {
        renderer?.update(sdk({ language: 'uk' }));
      });
      // Android reports the end of the load that the URL with the language has replaced.
      act(() => finishLoad());
      await open(nextFormUrl);

      expect(openURL).not.toHaveBeenCalled();
      expect(lastProps().source.uri).toBe(`${nextFormUrl}?reactNative=1&lang=uk`);
    });

    it('takes a response_url that looks like a form URL for response_url', async () => {
      const verificationCallback = await renderSdk(jest.fn(), { response_url: `https://customer.example.com/${NEXT_FORM_TOKEN}` });
      await open(`https://customer.example.com/${NEXT_FORM_TOKEN}`, true);

      expect(lastProps().source.uri).toBe(`${FORM_URL}?reactNative=1`);
      expect(verificationCallback.mock.calls).toEqual([[VERIFICATION]]);
    });

    it('opens it in the WebView when the first form was redirected to another host', async () => {
      await renderSdk();
      await open(`https://kyc.example.org/${FORM_TOKEN}`, true);
      act(() => finishLoad(`https://kyc.example.org/${FORM_TOKEN}`));

      expect(await open(NEXT_FORM_URL, true)).toBe(false);
      expect(openURL).not.toHaveBeenCalled();
      expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1`);
    });

    describe('when the app is busy, so Android loads the page before the SDK answers', () => {
      const MIDDLE_FORM_URL = `https://forms.kycaid.com/${'ef'.repeat(18)}`;

      // With the New Architecture the events of the page come before the older questions of the WebView.
      const loadWithoutAnswer = async (url: string, questions: string[]) => {
        await act(async () => {
          commitLoad(url);
          lastProps().onNavigationStateChange({ url });
        });
        for (const question of questions) {
          await open(question);
        }
        act(() => finishLoad(url));
      };

      beforeEach(() => {
        Platform.OS = 'android';
      });

      it('opens it after "Try again"', async () => {
        const verificationCallback = await renderSdk(jest.fn(), { language: 'uk' });
        act(() => commitLoad());
        await loadWithoutAnswer(NEXT_FORM_URL, [NEXT_FORM_URL]);
        await open(RESPONSE_URL);

        expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1`);
        expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
      });

      it.each([
        ['the same host', NEXT_FORM_URL],
        ['another host', `https://forms2.example.com/${NEXT_FORM_TOKEN}`],
      ])('keeps the language after an old form URL that redirects to %s', async (_name, nextFormUrl) => {
        const verificationCallback = await renderSdk(jest.fn(), { language: 'uk' });
        await loadWithoutAnswer(nextFormUrl, [nextFormUrl]);
        await open(RESPONSE_URL);

        expect(openURL).not.toHaveBeenCalled();
        expect(lastProps().source.uri).toBe(`${nextFormUrl}?reactNative=1&lang=uk`);
        expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
      });

      it('returns the last attempt when an old form URL goes through several newer ones', async () => {
        const verificationCallback = await renderSdk(jest.fn(), { language: 'uk' });
        await loadWithoutAnswer(NEXT_FORM_URL, [MIDDLE_FORM_URL, NEXT_FORM_URL]);
        await open(RESPONSE_URL);

        expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1&lang=uk`);
        expect(formTokens()).toEqual([NEXT_FORM_TOKEN, NEXT_FORM_TOKEN]);
        expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
      });

      it('returns the new attempt when the applicant has completed it before the SDK answers', async () => {
        const verificationCallback = await renderSdk();
        await act(async () => {
          const { onNavigationStateChange, onShouldStartLoadWithRequest } = lastProps();
          onNavigationStateChange({ url: NEXT_FORM_URL });
          onNavigationStateChange({ url: RESPONSE_URL });
          onShouldStartLoadWithRequest({ url: NEXT_FORM_URL });
          onShouldStartLoadWithRequest({ url: RESPONSE_URL });
        });

        expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
      });

      it.each([
        ['the same host', NEXT_FORM_URL],
        ['another host', `https://forms2.example.com/${NEXT_FORM_TOKEN}`],
      ])('opens it on %s when the WebView does not listen to the questions yet', async (_name, nextFormUrl) => {
        jest.useFakeTimers();

        try {
          const verificationCallback = await renderSdk(jest.fn(), { language: 'uk' });
          await loadWithoutAnswer(nextFormUrl, []);
          await act(async () => {
            await jest.advanceTimersByTimeAsync(1);
          });
          await open(RESPONSE_URL);

          expect(lastProps().source.uri).toBe(`${nextFormUrl}?reactNative=1&lang=uk`);
          expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
        } finally {
          jest.useRealTimers();
        }
      });

      it('does not take the end of the load of a previous attempt for the form on the screen', async () => {
        await renderSdk(jest.fn(), { language: 'uk' });
        await open(MIDDLE_FORM_URL);
        await open(`https://forms.kycaid.com/${'cd'.repeat(18)}`);
        act(() => finishLoad(`${MIDDLE_FORM_URL}?reactNative=1&lang=uk`));
        await open(NEXT_FORM_URL);

        expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1&lang=uk`);
      });
    });

    it('stays on it when a late event of the previous page comes', async () => {
      await renderSdk();
      await open(NEXT_FORM_URL, true);
      await act(async () => {
        lastProps().onNavigationStateChange({ url: `${FORM_URL}?reactNative=1` });
      });
      await open(RESPONSE_URL, true);

      expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1`);
      expect(formTokens()).toEqual([NEXT_FORM_TOKEN, NEXT_FORM_TOKEN]);
    });

    it('follows an old form URL that redirects to the newer attempt on another host', async () => {
      const nextFormUrl = `https://forms2.example.com/${NEXT_FORM_TOKEN}`;
      const verificationCallback = await renderSdk(jest.fn(), { language: 'uk' });

      expect(await open(nextFormUrl, true)).toBe(false);
      expect(await open(lastProps().source.uri, true)).toBe(true);
      await open(RESPONSE_URL, true);

      expect(lastProps().source.uri).toBe(`${nextFormUrl}?reactNative=1&lang=uk`);
      expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
    });

    it('does not return the previous attempt while the new one is open', async () => {
      let respondFirst: (value: object) => void = () => undefined;
      answerByFormToken(() => new Promise((resolve) => { respondFirst = resolve; }));
      const verificationCallback = await renderSdk();
      await open(RESPONSE_URL, true);
      await open(NEXT_FORM_URL, true);
      await act(async () => {
        respondFirst({ data: VERIFICATION });
      });
      expect(verificationCallback).not.toHaveBeenCalled();
      await open(RESPONSE_URL, true);

      expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
    });

    it('stays on it when the request of the previous attempt fails later', async () => {
      let failFirst: (error: Error) => void = () => undefined;
      answerByFormToken(() => new Promise((_resolve, reject) => { failFirst = reject; }));
      const verificationCallback = await renderSdk(jest.fn(), { response_url: 'myapp://done' });
      jest.useFakeTimers();

      try {
        await open('myapp://done', true);
        await open(NEXT_FORM_URL, true);
        for (let attempt = 0; attempt < 3; attempt++) {
          await act(async () => {
            failFirst(new Error('Network Error'));
            await jest.advanceTimersByTimeAsync(500);
          });
        }
      } finally {
        jest.useRealTimers();
      }

      expect(openURL).not.toHaveBeenCalled();
      expect(lastProps().source.uri).toBe(`${NEXT_FORM_URL}?reactNative=1`);

      await open('myapp://done', true);
      expect(verificationCallback.mock.calls).toEqual([[NEXT_VERIFICATION]]);
    });

    it.each([
      ['in a frame', NEXT_FORM_URL, false],
      ['on another host', `https://other.example.com/${NEXT_FORM_TOKEN}`, true],
      ['over http', `http://forms.kycaid.com/${NEXT_FORM_TOKEN}`, true],
      ['of a page without a form token', 'https://forms.kycaid.com/terms', true],
      ['deeper in the path', `https://forms.kycaid.com/files/${NEXT_FORM_TOKEN}`, true],
    ])('does not take a URL %s for a new attempt', async (_name, url, isTopFrame) => {
      const verificationCallback = await renderSdk();
      act(() => finishLoad());
      await open(url, isTopFrame);
      await open(RESPONSE_URL, true);

      expect(lastProps().source.uri).toBe(`${FORM_URL}?reactNative=1`);
      expect(verificationCallback.mock.calls).toEqual([[VERIFICATION]]);
    });

    it('keeps the form_token of the config when form_url has another one', async () => {
      await renderSdk(jest.fn(), { form_url: NEXT_FORM_URL });
      await open(`${NEXT_FORM_URL}/?reactNative=1`, true);
      await open(RESPONSE_URL, true);

      expect(formTokens()).toEqual([FORM_TOKEN, FORM_TOKEN]);
    });
  });

  it('opens form_url from the config with the language and sends no request', async () => {
    await renderSdk(jest.fn(), { language: 'uk' });

    expect(new Set(webviewProps.map(({ source }) => source.uri))).toEqual(new Set([`${FORM_URL}?reactNative=1&lang=uk`]));
    expect(mockedAxios.post).not.toHaveBeenCalled();
    expect(mockedAxios.get).not.toHaveBeenCalled();
  });

  it('opens the form in the language that the app passes later', async () => {
    await renderSdk();
    await act(async () => {
      renderer?.update(sdk({ language: 'uk' }));
    });

    expect(lastProps().source.uri).toBe(`${FORM_URL}?reactNative=1&lang=uk`);
  });

  it('keeps the opened form when the app renders again with another form_url', async () => {
    await renderSdk();
    await act(async () => {
      renderer?.update(sdk({ form_url: 'https://forms.kycaid.com/other', form_token: 'other' }));
    });
    await act(async () => {
      navigate(RESPONSE_URL, true);
    });

    expect(lastProps().source.uri).toBe(`${FORM_URL}?reactNative=1`);
    expect(statusRequests()[0][1]).toMatchObject({ headers: { 'form-token': FORM_TOKEN } });
  });

  it('asks the native module for the device ID when the form opens', async () => {
    await renderSdk();

    expect(NativeModules.RNSdk.getDeviceIdentity).toHaveBeenCalledTimes(1);
  });

  it('loads the Turnstile frames in the form without opening them outside', async () => {
    await renderSdk();
    finishLoad();

    expect(navigate('https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/turnstile/if/ov2/', false)).toBe(true);
    expect(navigate('about:blank', false)).toBe(true);
    expect(navigate('about:srcdoc', false)).toBe(true);
    expect(openURL).not.toHaveBeenCalled();
    expect(lastProps().javaScriptEnabled).not.toBe(false);
    expect(lastProps().domStorageEnabled).not.toBe(false);
    expect(lastProps().userAgent).toBeUndefined();
  });

  describe('with a config the SDK refuses', () => {
    let logError: jest.SpyInstance;

    beforeEach(() => {
      logError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      logError.mockRestore();
    });

    it.each([
      ['only api_token', { form_url: undefined, form_token: undefined, api_token: API_TOKEN }, /^KYCAID: api_token is not supported\./],
      ['api_token with a form', { api_token: API_TOKEN }, /^KYCAID: api_token is not supported\./],
      ['no form_url', { form_url: undefined }, /^KYCAID: form_url is required\./],
      ['no form_token', { form_token: undefined }, /^KYCAID: form_token is required\./],
    ])('logs one error for %s, opens nothing and sends nothing', async (_name, config, message) => {
      await renderSdk(jest.fn(), config);

      expect(logError.mock.calls).toEqual([[expect.stringMatching(message)]]);
      expect(JSON.stringify(logError.mock.calls)).not.toContain(API_TOKEN);
      expect(renderer?.toJSON()).toBeNull();
      expect(webviewProps).toHaveLength(0);
      expect(mockedAxios.get).not.toHaveBeenCalled();
      expect(mockedAxios.post).not.toHaveBeenCalled();
    });
  });
});
