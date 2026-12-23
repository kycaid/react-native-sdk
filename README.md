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

### Upgrading from 1.x

SDK 2.0.0 uses the upstream `react-native-webview` instead of the `@kycaid/react-native-webview` fork. Install the new packages first, then remove the fork, because both WebView packages contain the same native module, and rebuild the app:

```bash
$ npm install @kycaid/react-native-sdk@^2.0.0 react-native-webview@^14.0.1
$ npm uninstall @kycaid/react-native-webview
```

If your app already uses `react-native-webview` for its own screens, it must be version 14.0.1 or newer within 14.x. The props of the `KYCAID` component did not change. Apps on React Native older than 0.71 stay on SDK 1.x.

## Security: never put your `api_token` in the app

Your `api_token` is a full-access credential to your KYCAID account and it does not expire. Anything shipped in a mobile app, or sent from it, can be extracted by whoever holds the app. **Never embed your `api_token` in the app or send it to the device.**

The SDK authenticates with a `form_token` instead: a token scoped to one applicant and one form, which your own backend mints with the `api_token`.

1. Your backend creates (or finds) the applicant and calls [`POST /forms/{form_id}/urls`](https://docs.kycaid.com/objects/forms/retrieve-form-url) with your `api_token` and the `applicant_id` in the body.
2. Your backend returns `form_token`, `form_id` and `applicant_id` to the app.
3. The app passes them to the `KYCAID` component.

> **Upgrading:** earlier versions of this guide asked for an `api_token` in the app. If your app has ever shipped one, switch to `form_token` and rotate that `api_token` in the dashboard — it stays valid until you do.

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
const { form_token } = await response.json();
// return { form_token, form_id: FORM_ID, applicant_id: applicantId } to the app
```

App:

```jsx
import React from 'react';
import { SafeAreaView } from 'react-native';
import { KYCAID } from '@kycaid/react-native-sdk';

function App({ formToken, formId, applicantId }) {
    const handleVerificationCallback = (data) => {
        console.log(`Callback successfully received!`);
        console.log(`Verification ${data?.verification_id} has status: ${data?.status}`);
    };

    return (
        <SafeAreaView>
            <KYCAID
                config={{
                    form_token: formToken,
                    form_id: formId,
                    applicant_id: applicantId
                }}
                verificationCallback={handleVerificationCallback}
            />
        </SafeAreaView>
    )
}
```

The SDK sends the `form_token` in the `form-token` header. It never sends an unauthenticated request: without a `form_token` it logs a `KycaidConfigError` and does not call the API.

### Camera and microphone on Android

On Android, `react-native-webview` grants the camera and microphone to the page in the WebView without checking its origin, once your app holds the permission. The SDK keeps the WebView on the host that shows the KYCAID form and sends other sites to the system browser, but `react-native-webview` lets a page load if the app does not answer this check within 250 ms.

### Links to other apps on Android

On Android, `react-native-webview` does not tell an iframe from the page, so the SDK does not open `tel:`, `mailto:`, `intent:` and other app links that load in the form's own window: an iframe could open an app without a tap. Links that the form opens in a new window, such as the identity provider buttons, still open in the system.

## Reference
### Props

`api_url`
*string (2048)*

API endpoint URL.

`form_token` (Required)
*string (36)*

Form token minted by your backend with `POST /forms/{form_id}/urls`. Never pass your `api_token` to the app.

`applicant_id` (Required)
*string (36)*

The applicant’s unique identificator. Must be the applicant the `form_token` was minted for.

`form_id` (Required)
*string (36)*

The form unique identificator (can be taken in customer dashboard).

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
    
   
