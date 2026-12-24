import { NativeModules } from 'react-native';

const { RNSdk } = NativeModules

export default RNSdk

export type { VerificationData } from './store'
export type { Config } from './api/config';
export { KYCAID } from './App';
export { KycaidConfigError } from './api/config';
