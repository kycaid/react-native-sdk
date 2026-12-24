import { call, takeLatest } from 'redux-saga/effects';

import { GetVerificationFetch, GetVerificationReset } from '../actions';
import { GET_VERIFICATION_FETCH, GET_VERIFICATION_RESET } from '../constants';
import { getVerificationSaga } from './getVerificationSaga';

function* verificationSaga(action: GetVerificationFetch | GetVerificationReset) {
  if (action.type === GET_VERIFICATION_FETCH) {
    yield call(getVerificationSaga, action);
  }
}

export function* rootVerificationsSaga() {
  // A new attempt in the form resets the data: the request of the previous attempt stops there.
  yield takeLatest([GET_VERIFICATION_FETCH, GET_VERIFICATION_RESET], verificationSaga);
}
