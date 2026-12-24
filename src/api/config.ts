import { getOrigin, getScheme } from '../webview/navigationPolicy';

export class KycaidConfigError extends Error {
  constructor(message: string) {
    super(`KYCAID: ${message}`);
    this.name = 'KycaidConfigError';
  }
}

export interface Config {
  form_url: string;
  form_token: string;
  api_url?: string;
  response_url?: string;
  language?: string;
  /** @deprecated The SDK does not use it: form_token already names the applicant. */
  applicant_id?: string;
  /** @deprecated The SDK does not use it: form_token already names the form. */
  form_id?: string;
}

// An app written in JavaScript, or for SDK 2.x, can still pass api_token. Its value must not reach the log.
export const getConfigError = (config: Config & { api_token?: unknown }): KycaidConfigError | undefined => {
  if (config.api_token) {
    return new KycaidConfigError('api_token is not supported. Remove it from the app, create form_url and form_token on your server with POST /forms/{form_id}/urls and pass them to the SDK.');
  }

  if (getScheme(config.form_url) !== 'https' || !getOrigin(config.form_url)) {
    return new KycaidConfigError('form_url is required. Pass form_url from the response of POST /forms/{form_id}/urls to the SDK.');
  }

  if (!config.form_token) {
    return new KycaidConfigError('form_token is required. Mint it on your backend with POST /forms/{form_id}/urls and pass it to the SDK.');
  }

  return undefined;
};
