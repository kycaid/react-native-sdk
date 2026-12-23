import { NativeModules } from 'react-native';

const { RNSdk } = NativeModules

export default RNSdk

export type { VerificationData } from './store'
export type { Config } from './App';
export { KYCAID } from './App';
export { KycaidConfigError } from './api/auth';
