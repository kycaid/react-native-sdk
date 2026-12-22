import axios from 'axios';
import { put, retry } from 'redux-saga/effects';

import { apiConfig } from '../../../api/auth';
import {
  getVerificationData,
  getVerificationError,
  GetVerificationFetch,
  GetVerificationPayload,
} from '../actions';

const VERIFICATION_REQUEST_ATTEMPTS = 3;
const VERIFICATION_REQUEST_DELAY_MS = 500;
const VERIFICATION_REQUEST_TIMEOUT_MS = 15000;

export const getRequest = (payload: GetVerificationPayload) => {
  const requestConfig = apiConfig(payload);

  return axios.get(
    `${payload.api_url || 'https://api.kycaid.com'}/verifications/${payload.verification_id}`,
    { ...requestConfig, timeout: VERIFICATION_REQUEST_TIMEOUT_MS },
  );
};

export function* getVerificationSaga(action: GetVerificationFetch) {
  try {
    const { data } = yield retry(VERIFICATION_REQUEST_ATTEMPTS, VERIFICATION_REQUEST_DELAY_MS, getRequest, action.payload);

    yield put(getVerificationData(data));
  } catch (error: any) {
    console.log(`Error during fetch verification data: ${error.message} ${error.stack}`);

    yield put(getVerificationError(error));
  }
}
