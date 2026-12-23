import React, { FC, ReactElement, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { Provider, useDispatch, useSelector } from 'react-redux';
import { Dispatch } from 'redux';
import { configureStore } from './store/store';
import { getOrigin, isSameUrl, NavigationRequest, resolveNavigation } from './webview/navigationPolicy';
import {
  FormsAction,
  generateForm,
  getVerification,
  resetVerificationData,
  selectGenerateFormData,
  selectGetVerificationData,
  selectGetVerificationError,
  VerificationData,
  VerificationsAction,
} from './store';

export interface Config {
  form_id: string;
  applicant_id?: string;
  api_url?: string;
  response_url?: string;
  form_token?: string;
  api_token?: string;
  language?: string;
}

interface Props {
  config: Config;
  verificationCallback?: (data?: VerificationData) => void;
}

const KYCaidComponent: FC<Props> = ({
  config,
  verificationCallback,
}): ReactElement => {
  const dispatch = useDispatch<Dispatch<FormsAction | VerificationsAction>>();
  const generatedForm = useSelector(selectGenerateFormData);
  const verificationData = useSelector(selectGetVerificationData);
  const verificationError = useSelector(selectGetVerificationError);
  const requestedVerificationRef = useRef<string | undefined>(undefined);
  const [verificationFailed, setVerificationFailed] = useState(false);
  // An app deep link has no origin. The WebView cannot load one, and iOS throws on a link without a host.
  const responsePageUrl = getOrigin(config.response_url || '') ? config.response_url : undefined;

  useEffect(() => {
    dispatch(generateForm(config));
    dispatch(resetVerificationData());
  }, []);

  useEffect(() => {
    if (verificationData?.verification_id) {
      verificationCallback && verificationCallback(verificationData);
    }
  }, [verificationData?.verification_id]);

  useEffect(() => {
    if (verificationError && requestedVerificationRef.current) {
      requestedVerificationRef.current = undefined;
      setVerificationFailed(true);

      if (config.response_url && !responsePageUrl) {
        Linking.openURL(config.response_url).catch(() => undefined);
      }
    }
  }, [verificationError]);

  const requestVerification = () => {
    const verificationId = generatedForm?.verification_id;

    if (verificationId && requestedVerificationRef.current !== verificationId) {
      requestedVerificationRef.current = verificationId;
      dispatch(getVerification({
        api_url: config.api_url,
        form_token: config.form_token,
        api_token: config.api_token,
        verification_id: verificationId
      }));
    }
  }

  const onNavigationStateChange = (event: any) => {
    if (isSameUrl(event?.url, config.response_url)) {
      requestVerification();
    }
  }

  const formOrigin = getOrigin(generatedForm?.form_url || '');

  const onShouldStartLoadWithRequest = (request: NavigationRequest): boolean => {
    const decision = resolveNavigation(request, {
      formOrigin,
      responseUrl: config.response_url,
    });

    if (decision === 'complete') {
      requestVerification();

      // The form shows only its loader after the redirect, so let the response page through.
      return verificationFailed && !!responsePageUrl;
    } else if (decision === 'external') {
      Linking.openURL(request.url).catch(() => undefined);
    }

    return decision === 'allow';
  }

  const formUrl = generatedForm?.form_url ? `${generatedForm?.form_url}?reactNative=1${config.language ? `&lang=${config.language}` : ''}` : '';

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
    />
  );
}

export const KYCAID: FC<Props> = (props): ReactElement => {
  // A store per screen: a shared one shows the next screen the previous form and its result.
  const [store] = useState(configureStore);

  return (
    <Provider store={store}>
      <KYCaidComponent {...props} />
    </Provider>
  );
};
