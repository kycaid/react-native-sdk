import React, { FC, ReactElement, useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { Provider, useDispatch, useSelector } from 'react-redux';
import { Dispatch } from 'redux';
import { Config, getConfigError } from './api/config';
import { getDeviceHeaders } from './api/deviceHeaders';
import { configureStore } from './store/store';
import { canFollowRedirect, getOrigin, isSameUrl, NavigationRequest, resolveNavigation } from './webview/navigationPolicy';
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
  const verificationRequestedRef = useRef(false);
  const redirectedOriginRef = useRef('');
  const formShownRef = useRef(false);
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
      dispatch(getVerification({ api_url: config.api_url, form_token: form.form_token }));
    }
  }

  const onNavigationStateChange = (event: any) => {
    if (isSameUrl(event?.url, config.response_url)) {
      requestVerification();
    }
  }

  // form_url may redirect to another host. The WebView stays on the host the form was first shown on.
  const getFormOrigin = () => redirectedOriginRef.current || getOrigin(form.form_url);

  const followRedirect = (url: string) => {
    const origin = getOrigin(url);

    if (canFollowRedirect(getFormOrigin(), origin)) {
      redirectedOriginRef.current = origin;
    }
  }

  const onFormShown = (event: any) => {
    const url = event?.nativeEvent?.url;

    if (formShownRef.current || verificationFailed || !getOrigin(url) || isSameUrl(url, config.response_url)) {
      return;
    }

    followRedirect(url);
    formShownRef.current = true;
  }

  const onShouldStartLoadWithRequest = (request: NavigationRequest): boolean => {
    // iOS reports the end of the load late, when the form may already be in use: a tap is not a redirect, and
    // a title means that a page is shown. On Android the title says nothing before the page is shown.
    const pageInUse = request.navigationType === 'click' || (Platform.OS !== 'android' && !!request.title);
    const formLoading = !formShownRef.current && !verificationFailed && !pageInUse;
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

  const formUrl = `${form.form_url}${form.form_url.includes('?') ? '&' : '?'}reactNative=1${config.language ? `&lang=${config.language}` : ''}`;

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
      // Android starts a load when the page is shown, iOS on every redirect before that.
      onLoadStart={Platform.OS === 'android' ? onFormShown : undefined}
      onLoadEnd={onFormShown}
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
