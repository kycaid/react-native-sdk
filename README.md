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

SDK 3.0.0 opens the form by `form_url` and does not accept `api_token`:

1. Return `form_url` together with `form_token` from your backend, and pass both to the `KYCAID` component. `form_id` and `applicant_id` are not needed any more.
2. Remove `api_token` from the app. With `api_token` in the config the SDK logs a `KycaidConfigError` and does not open the form. If your app has ever contained an `api_token`, rotate it in the dashboard.
3. Rebuild the app, because the SDK has new native code. On iOS, run `cd ios && pod install` first.
4. Declare the collection of the device ID in the stores, see [Device identifier](#device-identifier).

### Upgrading from 1.x

SDK 2.0.0 and later use the upstream `react-native-webview` instead of the `@kycaid/react-native-webview` fork. Install the new packages first, then remove the fork, because both WebView packages contain the same native module, and rebuild the app:

```bash
$ npm install @kycaid/react-native-sdk@^3.0.0 react-native-webview@^14.0.1
$ npm uninstall @kycaid/react-native-webview
```

If your app already uses `react-native-webview` for its own screens, it must be version 14.0.1 or newer within 14.x. Then follow [Upgrading from 2.x](#upgrading-from-2x). Apps on React Native older than 0.71 stay on SDK 1.x.

## Security: never put your `api_token` in the app

Your `api_token` is a full-access credential to your KYCAID account and it does not expire. Anything shipped in a mobile app, or sent from it, can be extracted by whoever holds the app. **Never embed your `api_token` in the app or send it to the device.**

The SDK does not accept an `api_token`. It authenticates with a `form_token` instead: a token scoped to one applicant and one form, which your own backend mints with the `api_token`.

1. Your backend creates (or finds) the applicant and calls [`POST /forms/{form_id}/urls`](https://docs.kycaid.com/objects/forms/retrieve-form-url) with your `api_token` and the `applicant_id` in the body.
2. Your backend returns `form_url` and `form_token` from the response to the app.
3. The app passes them to the `KYCAID` component.

Create a new form URL on your server for each start of the SDK. The SDK returns the verification of the `form_token` it was started with.

> **Upgrading:** earlier versions of this guide asked for an `api_token` in the app. If your app has ever shipped one, switch to `form_url` and `form_token`, and rotate that `api_token` in the dashboard — it stays valid until you do.

## Usage

Backend (example, Node.js):

```js
// Runs on your server. The api_token never leaves it.
const response = await fetch(`https://api.kycaid.com/forms/${FORM_ID}/urls`, {
    method: 'POST',
    headers: {
        'Authorization': `Token ${process.env.KYCAID_API_TOKEN}`,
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
        <SafeAreaView>
            <KYCAID
                config={{
                    form_url: formUrl,
                    form_token: formToken
                }}
                verificationCallback={handleVerificationCallback}
            />
        </SafeAreaView>
    )
}
```

Render the component after you have both values. Without a valid `form_url` or without a `form_token` the SDK logs a `KycaidConfigError`, does not open the form and does not call the API. A form that is open does not change when you pass another `form_url` or `form_token`.

The SDK sends the `form_token` in the `form-token` header. The form loads Cloudflare Turnstile from `https://challenges.cloudflare.com`.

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

Value of `form_token` from the same response. Never pass your `api_token` to the app.

`response_url`
*string*

When the form navigates to this URL, the SDK fetches the verification and calls `verificationCallback`. The page itself is loaded only if the verification could not be fetched; an app deep link (`myapp://done`) is then opened through the system instead. Without `response_url` the callback is not called, and a redirect from the form to another origin opens in the system browser.

`language`
*string*

Form language code.

`verificationCallback`
*function*

The callback which triggered when the form was completed by the applicant.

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

[Additional API reference](https://www.npmjs.com/package/react-native-create-lib)   
    
   
