import React, { FC, ReactElement, useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { Provider, useDispatch, useSelector } from 'react-redux';
import { Dispatch } from 'redux';
import { Config, getConfigError } from './api/config';
import { getDeviceHeaders } from './api/deviceHeaders';
import { configureStore } from './store/store';
import {
  canFollowRedirect,
  getFormToken,
  getOrigin,
  isSameUrl,
  NavigationRequest,
  resolveNavigation,
} from './webview/navigationPolicy';
import {
  getVerification,
  resetVerificationData,
  selectGetVerificationData,
  selectGetVerificationError,
  VerificationData,
  VerificationsAction,
} from './store';

interface Props {
  config: Config;
  verificationCallback?: (data?: VerificationData) => void;
}

interface FormProps extends Props {
  form: Pick<Config, 'form_url' | 'form_token'>;
}

const KYCaidComponent: FC<FormProps> = ({
  config,
  form,
  verificationCallback,
}): ReactElement => {
  const dispatch = useDispatch<Dispatch<VerificationsAction>>();
  const verificationData = useSelector(selectGetVerificationData);
  const verificationError = useSelector(selectGetVerificationError);
  // The attempt on the screen: the one of the config, then each one that the applicant starts in the form.
  const [attempt, setAttempt] = useState({ ...form, keepsLanguage: false });
  // The WebView can report several navigations before the next render.
  const attemptRef = useRef(attempt);
  const openedFormTokensRef = useRef([form.form_token, getFormToken(form.form_url)]);
  const verificationRequestedRef = useRef(false);
  const redirectedOriginRef = useRef('');
  const formShownRef = useRef(false);
  // The navigation that the SDK stopped to open the attempt itself.
  const stoppedRequestRef = useRef<NavigationRequest | undefined>(undefined);
  const [verificationFailed, setVerificationFailed] = useState(false);
  // An app deep link has no origin. The WebView cannot load one, and iOS throws on a link without a host.
  const responsePageUrl = getOrigin(config.response_url || '') ? config.response_url : undefined;

  useEffect(() => {
    // Creates the device ID at the first start, and tells the developer at once when the native module is missing.
    getDeviceHeaders();
    dispatch(resetVerificationData());
  }, []);

  useEffect(() => {
    if (verificationData?.verification_id) {
      verificationCallback && verificationCallback(verificationData);
    }
  }, [verificationData?.verification_id]);

  useEffect(() => {
    if (verificationError && verificationRequestedRef.current) {
      setVerificationFailed(true);

      // The SDK loads the response page itself, and that load must not ask for the verification again. A deep link
      // leaves the form open, so its next redirect can.
      if (config.response_url && !responsePageUrl) {
        verificationRequestedRef.current = false;
        Linking.openURL(config.response_url).catch(() => undefined);
      }
    }
  }, [verificationError]);

  const requestVerification = () => {
    if (!verificationRequestedRef.current) {
      verificationRequestedRef.current = true;
      dispatch(getVerification({ api_url: config.api_url, form_token: attemptRef.current.form_token }));
    }
  }

  // form_url may redirect to another host. The WebView stays on the host the form was first shown on.
  const getFormOrigin = () => redirectedOriginRef.current || getOrigin(attemptRef.current.form_url);

  const followRedirect = (url: string) => {
    const origin = getOrigin(url);

    if (canFollowRedirect(getFormOrigin(), origin)) {
      redirectedOriginRef.current = origin;
    }
  }

  // "Try again", or an old form URL of an applicant who has a newer one, leads to a URL with another form token and
  // without the parameters of the SDK. The SDK opens it itself, and returns the verification of that attempt.
  const openNextAttempt = (request: NavigationRequest, formLoading: boolean): boolean => {
    const { url } = request;
    const formToken = getFormToken(url);
    const origin = getOrigin(url);
    // After a redirect to another host, the API still creates new form URLs on the first one.
    const isFormHost = [getFormOrigin(), getOrigin(attemptRef.current.form_url), getOrigin(form.form_url)].includes(origin)
      || (formLoading && canFollowRedirect(getFormOrigin(), origin));

    if (
      !formToken
      || !isFormHost
      || isSameUrl(url, config.response_url)
      || openedFormTokensRef.current.includes(formToken)
    ) {
      return false;
    }

    // The form remembers the language that the applicant picked in it, per host.
    const keepsLanguage = formShownRef.current && origin === getFormOrigin();

    openedFormTokensRef.current.push(formToken);
    stoppedRequestRef.current = request;
    verificationRequestedRef.current = false;
    redirectedOriginRef.current = '';
    formShownRef.current = false;
    setVerificationFailed(false);
    dispatch(resetVerificationData());
    attemptRef.current = { form_url: url, form_token: formToken, keepsLanguage };
    setAttempt(attemptRef.current);

    return true;
  }

  const isPageOfAttempt = (url: string): boolean => {
    const { form_url, form_token } = attemptRef.current;
    const formToken = getFormToken(url);

    return !formToken || [form_token, getFormToken(form_url)].includes(formToken);
  }

  const isFormLoading = () => !formShownRef.current && !verificationFailed;

  const onNavigationStateChange = (event: any) => {
    if (isSameUrl(event?.url, config.response_url)) {
      requestVerification();
    } else if (!isPageOfAttempt(event?.url)) {
      // Android shows the page of a new attempt when the app does not answer in time. This event can come before the
      // older calls of onShouldStartLoadWithRequest, so they go first. The call for this page is lost when the WebView
      // does not listen yet, right after the first render.
      setTimeout(() => openNextAttempt({ url: event.url, title: event.title }, isFormLoading()), 0);
    }
  }

  const onFormShown = (event: any) => {
    const url = event?.nativeEvent?.url;

    if (formShownRef.current || verificationFailed || !getOrigin(url) || isSameUrl(url, config.response_url)) {
      return;
    }

    // When the app does not answer in time, Android shows the page of a new attempt before the SDK opens it.
    if (isSameUrl(url, stoppedRequestRef.current?.url) || !isPageOfAttempt(url)) {
      return;
    }

    followRedirect(url);
    formShownRef.current = true;
  }

  const onShouldStartLoadWithRequest = (request: NavigationRequest): boolean => {
    // iOS reports the end of the load late, when the form may already be in use: a tap is not a redirect, and
    // a title means that a page is shown. A form URL that redirects can still have the title of the previous
    // attempt. On Android the title says nothing before the page is shown.
    const isPreviousTitle = request.title === stoppedRequestRef.current?.title && !!getFormToken(request.url);
    const pageShown = Platform.OS !== 'android' && !!request.title && !isPreviousTitle;
    const pageInUse = request.navigationType === 'click' || pageShown;
    const formLoading = isFormLoading() && !pageInUse;

    if (request.isTopFrame !== false && openNextAttempt(request, formLoading)) {
      return false;
    }

    const decision = resolveNavigation(request, {
      formOrigin: getFormOrigin(),
      responseUrl: config.response_url,
      formLoading,
      knowsFrame: Platform.OS !== 'android',
    });

    if (decision === 'complete') {
      requestVerification();

      // The form shows only its loader after the redirect, so let the response page through.
      return verificationFailed && !!responsePageUrl;
    } else if (decision === 'external') {
      Linking.openURL(request.url).catch(() => undefined);
    }

    if (decision === 'allow' && formLoading && request.isTopFrame !== false) {
      followRedirect(request.url);
    }

    return decision === 'allow';
  }

  const language = attempt.keepsLanguage ? undefined : config.language;
  const formUrl = `${attempt.form_url}${attempt.form_url.includes('?') ? '&' : '?'}reactNative=1${language ? `&lang=${language}` : ''}`;

  const sourceUrl = verificationFailed && responsePageUrl ? responsePageUrl : formUrl;

  return (
    <WebView
      originWhitelist={['*']}
      bounces={true}
      allowsInlineMediaPlayback={true}
      mediaPlaybackRequiresUserAction={false}
      startInLoadingState={true}
      allowsFullscreenVideo={true}
      mediaCapturePermissionGrantType={'grantIfSameHostElseDeny'}
      autoManageStatusBarEnabled={false}
      useWebView2={true}
      incognito={true}
      allowFileAccess={false}
      allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false}
      source={{
        uri: sourceUrl
      }}
      onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
      onNavigationStateChange={onNavigationStateChange}
      // Android starts a load when the page is shown, and reports the end of a load that another one has replaced.
      // iOS starts a load on every redirect before the page is shown.
      onLoadStart={Platform.OS === 'android' ? onFormShown : undefined}
      onLoadEnd={Platform.OS === 'android' ? undefined : onFormShown}
    />
  );
}

export const KYCAID: FC<Props> = (props): ReactElement | null => {
  // form_url and form_token stay as they were at the start: they belong together, and a new URL would start the form again.
  const [form] = useState(props.config);
  const [configError] = useState(() => getConfigError(props.config));
  // A store per screen: a shared one shows the next screen the previous form and its result.
  const [store] = useState(configureStore);

  useEffect(() => {
    if (configError) {
      console.error(configError.message);
    }
  }, []);

  if (configError) {
    return null;
  }

  return (
    <Provider store={store}>
      <KYCaidComponent {...props} form={form} />
    </Provider>
  );
};
