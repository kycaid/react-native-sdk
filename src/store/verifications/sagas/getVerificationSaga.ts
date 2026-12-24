import axios from 'axios';
import { call, put, retry } from 'redux-saga/effects';

import { getDeviceHeaders } from '../../../api/deviceHeaders';
import {
  getVerificationData,
  getVerificationError,
  GetVerificationFetch,
  GetVerificationPayload,
} from '../actions';

const VERIFICATION_REQUEST_ATTEMPTS = 3;
const VERIFICATION_REQUEST_DELAY_MS = 500;
const VERIFICATION_REQUEST_TIMEOUT_MS = 15000;

const getRequest = (
  { api_url, form_token }: GetVerificationPayload,
  path: string,
  deviceHeaders: Record<string, string>,
) => axios.get(`${api_url || 'https://api.kycaid.com'}${path}`, {
  headers: { 'form-token': form_token, ...deviceHeaders },
  timeout: VERIFICATION_REQUEST_TIMEOUT_MS,
});

export const getVerificationId = async (
  payload: GetVerificationPayload,
  deviceHeaders: Record<string, string>,
): Promise<string> => {
  const { data } = await getRequest(payload, '/forms/verification-status', deviceHeaders);

  if (!data?.verification_id) {
    throw new Error('The form token has no verification yet');
  }

  return data.verification_id;
};

export const getVerificationById = (
  payload: GetVerificationPayload,
  verificationId: string,
  deviceHeaders: Record<string, string>,
) => getRequest(payload, `/verifications/${verificationId}`, deviceHeaders);

export function* getVerificationSaga({ payload }: GetVerificationFetch) {
  try {
    const deviceHeaders: Record<string, string> = yield call(getDeviceHeaders);
    const verificationId: string = yield retry(
      VERIFICATION_REQUEST_ATTEMPTS, VERIFICATION_REQUEST_DELAY_MS, getVerificationId, payload, deviceHeaders,
    );
    const { data } = yield retry(
      VERIFICATION_REQUEST_ATTEMPTS, VERIFICATION_REQUEST_DELAY_MS, getVerificationById, payload, verificationId, deviceHeaders,
    );

    yield put(getVerificationData(data));
  } catch (error: any) {
    console.log(`Error during fetch verification data: ${error.message} ${error.stack}`);

    yield put(getVerificationError(error));
  }
}
