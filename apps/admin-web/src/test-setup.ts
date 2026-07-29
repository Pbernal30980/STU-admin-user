import { setupZonelessTestEnv } from 'jest-preset-angular/setup-env/zoneless';

setupZonelessTestEnv({
  errorOnUnknownElements: true,
  errorOnUnknownProperties: true,
});

if (typeof globalThis.fetch !== 'function') {
  (globalThis as typeof globalThis & { fetch: typeof fetch }).fetch =
    (() => Promise.reject(new Error('Fetch is not implemented in this test environment.'))) as typeof fetch;
}

if (typeof globalThis.Headers === 'undefined') {
  class HeadersMock {}
  (globalThis as typeof globalThis & { Headers: typeof HeadersMock }).Headers = HeadersMock;
}

if (typeof globalThis.Request === 'undefined') {
  class RequestMock {}
  (globalThis as typeof globalThis & { Request: typeof RequestMock }).Request = RequestMock;
}

if (typeof globalThis.Response === 'undefined') {
  class ResponseMock {}
  (globalThis as typeof globalThis & { Response: typeof ResponseMock }).Response = ResponseMock;
}
