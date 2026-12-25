import { combineReducers } from 'redux';
import { all, call } from 'redux-saga/effects';

import { verificationsReducer, VerificationsState, rootVerificationsSaga } from './verifications';

export * from './verifications';

export interface RootState {
  verifications: VerificationsState;
}

export const rootReducer = combineReducers({
  verifications: verificationsReducer,
});

export function* rootSaga() {
  yield all([
    call(rootVerificationsSaga),
  ]);
}
