# KYCAID React Native SDK
A React Native component that allows you to quickly integrate the KYCAID service to identify your customer (KYC/KYB).

![Example of usage KYCAID component](./example/screenshot.png "Screenshot")

## Installation   

Install the SDK **together with** `@kycaid/react-native-webview`, which the SDK renders the verification form in. The WebView has native code, and React Native autolinking links only the packages listed in your app's own `package.json`: if the WebView is installed only as a dependency of the SDK, its native module is not linked and the SDK fails at runtime with `Cannot read property 'isFileUploadSupported' of null`. On iOS, run `cd ios && pod install` afterwards. On Android, `@kycaid/react-native-webview` 22.6.3 or newer is required for apps with `compileSdkVersion` 33 or newer and for apps on the New Architecture (the default since React Native 0.76); it needs React Native 0.65 or newer.

```bash
$ npm install @kycaid/react-native-sdk @kycaid/react-native-webview
```
   
## Usage
    
```jsx
import React from 'react';
import { SafeAreaView } from 'react-native';
import { KYCAID } from '@kycaid/react-native-sdk';

function App() {
    const handleVerificationCallback = (data) => {
        console.log(`Callback successfully received!`);
        console.log(`Verification ${data?.verification_id} has status: ${data?.status}`);
    };

    return (
        <SafeAreaView>
            <KYCAID
                config={{
                    api_url: '<api_url>',
                    api_token: '<api_token>', 
                    applicant_id: '<applicant_id>', 
                    form_id: '<form_id>'
                }}
                verificationCallback={handleVerificationCallback}
            />
        </SafeAreaView>
    )
}
```

## Reference
### Props

`api_url`
*string (2048)*

API endpoint URL.

`api_token` (Required)
*string (36)*

API authorization token (can be taken in customer dashboard).

`applicant_id`
*string (36)*

The applicant’s unique identificator.

`form_id` (Required)
*string (36)*

The form unique identificator (can be taken in customer dashboard).

`verificationCallback`
*function*

The callback which triggered when the form was completed by the applicant.

## Documentation

[Additional API reference](https://www.npmjs.com/package/react-native-create-lib)   
    
   
