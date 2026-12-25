# KYCAID React Native SDK
A React Native component that allows you to quickly integrate the KYCAID service to identify your customer (KYC/KYB).

![Example of usage KYCAID component](./example/screenshot.png "Screenshot")

## Installation

Requirements: React Native 0.71 or newer, React 18 or newer, Android API level 24 or newer.

Install the SDK **together with** [`react-native-webview`](https://github.com/react-native-webview/react-native-webview) 14, which the SDK renders the verification form in. It is a peer dependency: the WebView has native code, and React Native autolinking links only the packages listed in your app's own `package.json`.

```bash
$ npm install @kycaid/react-native-sdk react-native-webview@^14.0.1
```

On iOS, run `cd ios && pod install` afterwards.

### Upgrading from 2.x

SDK 3.0.0 opens the form by `form_url`:

1. Return `form_url` together with `form_token` from your backend, and pass both to the `KYCAID` component.
2. Keep only the fields from [Props](#props) in the config. `form_id` and `applicant_id` are not needed any more.
3. Rebuild the app, because the SDK has new native code. On iOS, run `cd ios && pod install` first.
4. Declare the collection of the device ID in the stores, see [Device identifier](#device-identifier).

### Upgrading from 1.x

SDK 2.0.0 and later use the upstream `react-native-webview` instead of the `@kycaid/react-native-webview` fork. Install the new packages first, then remove the fork, because both WebView packages contain the same native module, and rebuild the app:

```bash
$ npm install @kycaid/react-native-sdk@^3.0.0 react-native-webview@^14.0.1
$ npm uninstall @kycaid/react-native-webview
```

If your app already uses `react-native-webview` for its own screens, it must be version 14.0.1 or newer within 14.x. Then follow [Upgrading from 2.x](#upgrading-from-2x).

## How it works

The SDK opens a form URL and authenticates with a `form_token`: a token for one applicant and one form. Your backend creates both with your [API key](https://docs.kycaid.com/api/getting-your-api-key).

First set **Redirect URL** in the settings of the form in the Dashboard, for example `https://kyc.example.com/complete`. The form opens this URL when the applicant finishes, and the SDK recognises it. Then, for each verification:

1. Your backend creates (or finds) the applicant and calls [`POST /forms/{form_id}/urls`](https://docs.kycaid.com/objects/forms/retrieve-form-url) with the `applicant_id` in the body.
2. Your backend returns `form_url` and `form_token` from the response to the app.
3. The app passes them to the `KYCAID` component, with the Redirect URL of the form as `response_url`.
4. The applicant completes the form and taps **Complete** on its status page. The form opens the Redirect URL, and the SDK fetches the verification and calls `verificationCallback`.

By default the form shows the status page and waits for the tap. To open the URL without it, turn on **Skip status page** in the settings of the form in the Dashboard. If the applicant closes the screen before the form opens the URL, `verificationCallback` is not called.

If the form has **Allow new attempts** turned on, a declined applicant can tap **Try again**. The SDK opens the new attempt, and `verificationCallback` gets the verification of the attempt in which the applicant tapped **Complete**.

Do not send `redirect_url` in the request of your server. It replaces the Redirect URL for one form URL only: a new attempt opens the URL from the settings again, and a form URL that the applicant has not completed yet can be returned with the `redirect_url` of an earlier request. The SDK recognises only `response_url`.

> **Keep your API key on your server.** Anyone who has it can send requests on behalf of your project. Never put it in the app.

Create a new form URL on your server for each start of the SDK. If the applicant already has a newer attempt, an old form URL can open that one.

## Usage

Backend (example, Node.js):

```js
// Runs on your server. The API key never leaves it.
const response = await fetch(`https://api.kycaid.com/forms/${FORM_ID}/urls`, {
    method: 'POST',
    headers: {
        'Authorization': `Token ${process.env.KYCAID_API_KEY}`,
        'Content-Type': 'application/json',
    },
    body: JSON.stringify({ applicant_id: applicantId }),
});
if (!response.ok) throw new Error(`KYCAID form URL request failed: ${response.status}`);
const { form_url, form_token } = await response.json();
// return { form_url, form_token } to the app
```

App:

```jsx
import React from 'react';
import { SafeAreaView } from 'react-native';
import { KYCAID } from '@kycaid/react-native-sdk';

function App({ formUrl, formToken }) {
    const handleVerificationCallback = (data) => {
        console.log(`Callback successfully received!`);
        console.log(`Verification ${data?.verification_id} has status: ${data?.status}`);
    };

    return (
        <SafeAreaView style={{ flex: 1 }}>
            <KYCAID
                config={{
                    form_url: formUrl,
                    form_token: formToken,
                    // Redirect URL from the settings of the form.
                    response_url: 'https://kyc.example.com/complete',
                }}
                verificationCallback={handleVerificationCallback}
            />
        </SafeAreaView>
    )
}
```

Render the component after you have `form_url` and `form_token`, in a container that has a height, for example `flex: 1`. On Android 15 and newer, an app with target SDK 35 or newer also draws under the status bar, and `SafeAreaView` of React Native adds no padding there: add it yourself, for example with `react-native-safe-area-context`, or the status bar covers the top of the form. Without a valid `form_url` or without a `form_token` the SDK logs a `KycaidConfigError`, does not open the form and does not call the API. A form that is open does not change when you pass another `form_url` or `form_token`.

The SDK sends the `form_token` in the `form-token` header. The form loads Cloudflare Turnstile from `https://challenges.cloudflare.com`.

The status in `verificationCallback` can still change after the applicant completes the form. Take the final result on your server from the [Verification completed](https://docs.kycaid.com/callbacks/verification-completed) callback.

### App permissions

The form takes photos and video, so declare the permissions in your app.

iOS, `Info.plist`: `NSCameraUsageDescription`, `NSMicrophoneUsageDescription` and `NSPhotoLibraryUsageDescription`, each with a text for the applicant.

Android, `AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
```

### Device identifier

For fraud prevention, the SDK sends these headers with its API requests:

- `X-Device-Fingerprint`: SHA-256 hash of the device identifier of the system (`ANDROID_ID` on Android, `identifierForVendor` on iOS). The identifier itself does not leave the device.
- `X-Device-Id`: random ID that the SDK creates once for each installation of your app.
- `X-Kycaid-Sdk-Version`: version of the SDK.

Declare the collection of the device ID in the Google Play data safety form and in the App Store privacy details. On iOS the SDK includes a privacy manifest.

### Camera and microphone on Android

On Android, `react-native-webview` grants the camera and microphone to the page in the WebView without checking its origin, once your app holds the permission. The SDK keeps the WebView on the host that shows the KYCAID form and sends other sites to the system browser, but `react-native-webview` lets a page load if the app does not answer this check within 250 ms.

### Links to other apps on Android

On Android, `react-native-webview` does not tell an iframe from the page, so the SDK does not open `tel:`, `mailto:`, `intent:` and other app links that load in the form's own window: an iframe could open an app without a tap. Links that the form opens in a new window, such as the identity provider buttons, still open in the system.

## Reference
### Props

`api_url`
*string (2048)*

API endpoint URL.

`form_url` (Required)
*string (2048)*

Value of `form_url` from the response of `POST /forms/{form_id}/urls`. The protocol must be `https`.

`form_token` (Required)
*string (36)*

Value of `form_token` from the same response.

`response_url`
*string*

The **Redirect URL** from the settings of the form, see [How it works](#how-it-works). When the form navigates to this URL, the SDK fetches the verification and calls `verificationCallback`. The page itself is loaded only if the verification could not be fetched; an app deep link (`myapp://done`) is then opened through the system instead. Without `response_url` the callback is not called, and a redirect from the form to another origin opens in the system browser.

`language`
*string*

Form language code.

`verificationCallback`
*function*

Called with the data of the verification (`verification_id`, `status` and other fields) after the form opens `response_url`.

## Example app

The app in `example/` runs the SDK from the sources in this repository. Put your values into `example/App.tsx`, then:

```bash
$ npm install
$ npm --prefix example install
$ cd example && bundle install && cd ios && bundle exec pod install && cd ../..   # iOS only
$ npm start
$ npm run run:ios       # or: npm run run:android
```

## Documentation

- [Form integration](https://docs.kycaid.com/guides/form-integration)
- [Retrieve form URL](https://docs.kycaid.com/objects/forms/retrieve-form-url)
