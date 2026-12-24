import { getConfigError, KycaidConfigError } from '../src/api/config';

const FORM_TOKEN = '7b8a1a740727094ea51b5715b2fcc1c47571';
const API_TOKEN = 'f1e2d3c40727094ea51b5715b2fcc1c47571';
const config = { form_url: `https://forms.kycaid.com/${FORM_TOKEN}`, form_token: FORM_TOKEN };

const API_TOKEN_ERROR = 'KYCAID: api_token is not supported. Remove it from the app, create form_url and form_token on your server with POST /forms/{form_id}/urls and pass them to the SDK.';
const FORM_URL_ERROR = 'KYCAID: form_url is required. Pass form_url from the response of POST /forms/{form_id}/urls to the SDK.';
const FORM_TOKEN_ERROR = 'KYCAID: form_token is required. Mint it on your backend with POST /forms/{form_id}/urls and pass it to the SDK.';

describe('getConfigError', () => {
  it('accepts form_url and form_token, with or without the fields the SDK does not use', () => {
    expect(getConfigError(config)).toBeUndefined();
    expect(getConfigError({ ...config, applicant_id: 'c4d5e6f7', form_id: 'a1b2c3d4' })).toBeUndefined();
    expect(getConfigError({ ...config, api_token: undefined })).toBeUndefined();
  });

  it.each([
    ['only api_token', { api_token: API_TOKEN }],
    ['api_token with form_url and form_token', { ...config, api_token: API_TOKEN }],
  ])('refuses %s and does not name its value', (_name, refused: any) => {
    const error = getConfigError(refused);

    expect(error).toBeInstanceOf(KycaidConfigError);
    expect(error?.message).toBe(API_TOKEN_ERROR);
    expect(`${error?.message} ${error?.stack}`).not.toContain(API_TOKEN);
  });

  it.each([undefined, null, '', 'not a url', 'https://', 'http://forms.kycaid.com/1', 'myapp://form', 'javascript:alert(1)', FORM_TOKEN])(
    'refuses form_url %p',
    (formUrl: any) => {
      expect(getConfigError({ ...config, form_url: formUrl })?.message).toBe(FORM_URL_ERROR);
    },
  );

  it.each([undefined, null, ''])('refuses form_token %p', (formToken: any) => {
    expect(getConfigError({ ...config, form_token: formToken })?.message).toBe(FORM_TOKEN_ERROR);
  });
});
