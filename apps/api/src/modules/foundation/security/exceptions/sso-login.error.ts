/** A failed SSO sign-in; `code` is passed to the frontend callback page. */
export class SsoLoginError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
