export type NavigationDecision = 'allow' | 'complete' | 'external' | 'block';

export interface NavigationRequest {
  url: string;
  isTopFrame?: boolean;
  title?: string;
  navigationType?: string;
}

export interface NavigationPolicyOptions {
  formOrigin: string;
  responseUrl?: string;
  // The form page is not shown yet, so an off-origin navigation is a redirect of form_url itself.
  formLoading?: boolean;
  // False when the platform reports an iframe navigation as one of the page (Android).
  knowsFrame?: boolean;
}

const URL_PATTERN = /^([a-z][a-z0-9+.-]*):(?:\/\/([^/?#\\]*))?/i;
const DEFAULT_PORTS: Record<string, string> = { http: '80', https: '443' };
const WEB_SCHEMES = ['http', 'https'];
const BLOCKED_SCHEMES = ['about', 'blob', 'data', 'file', 'javascript'];
const ALLOWED_TOP_FRAME_URLS = ['about:blank'];
// The forms app takes the form token from the path: https://forms.kycaid.com/<form_token>
const FORM_TOKEN_PATH_PATTERN = /^\/([0-9a-f-]{36})\/?(?:[?#]|$)/i;

export const getScheme = (url: string): string => {
  const match = URL_PATTERN.exec(url || '');

  return match ? match[1].toLowerCase() : '';
};

export const getOrigin = (url: string): string => {
  const match = URL_PATTERN.exec(url || '');
  const scheme = match ? match[1].toLowerCase() : '';

  if (!match || !WEB_SCHEMES.includes(scheme) || !match[2]) {
    return '';
  }

  const authority = match[2].slice(match[2].lastIndexOf('@') + 1).toLowerCase();
  const [, host, port] = /^(\[[^\]]*\]|[^:]*)(?::(\d*))?$/.exec(authority) || [];

  if (!host) {
    return '';
  }

  return port && port !== DEFAULT_PORTS[scheme]
    ? `${scheme}://${host}:${port}`
    : `${scheme}://${host}`;
};

export const getFormToken = (url: string): string => {
  const match = URL_PATTERN.exec(url || '');
  const [, formToken = ''] = (match && FORM_TOKEN_PATH_PATTERN.exec(url.slice(match[0].length))) || [];

  return formToken;
};

const normalizeUrl = (url: string): string => {
  const origin = getOrigin(url);

  if (!origin) {
    return url;
  }

  const rest = url.slice((URL_PATTERN.exec(url) as RegExpExecArray)[0].length);

  return `${origin}${rest.startsWith('/') ? '' : '/'}${rest}`;
};

// The WebView reports URLs normalised: https://example.com comes back as https://example.com/
export const isSameUrl = (first?: string, second?: string): boolean =>
  !!first && !!second && normalizeUrl(first) === normalizeUrl(second);

// The form may move to another host, but not from https to http.
export const canFollowRedirect = (formOrigin: string, origin: string): boolean =>
  !!formOrigin && !!origin && (getScheme(origin) === 'https' || getScheme(formOrigin) === 'http');

export const resolveNavigation = (
  { url, isTopFrame }: NavigationRequest,
  { formOrigin, responseUrl, formLoading = false, knowsFrame = true }: NavigationPolicyOptions,
): NavigationDecision => {
  if (isTopFrame === false) {
    return 'allow';
  }

  if (isSameUrl(url, responseUrl)) {
    return 'complete';
  }

  if (ALLOWED_TOP_FRAME_URLS.includes(url)) {
    return 'allow';
  }

  const origin = getOrigin(url);

  if (origin && formOrigin && origin === formOrigin) {
    return 'allow';
  }

  if (formLoading && canFollowRedirect(formOrigin, origin)) {
    return 'allow';
  }

  if (origin) {
    return 'external';
  }

  const scheme = getScheme(url);

  // An app link may come from an iframe nobody tapped, so it must not leave the SDK by itself.
  return !knowsFrame || !scheme || BLOCKED_SCHEMES.includes(scheme) || WEB_SCHEMES.includes(scheme)
    ? 'block'
    : 'external';
};
