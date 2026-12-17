/** A failed OAuth sign-in; `code` is passed to the frontend callback page. */
export class OAuthLoginError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
