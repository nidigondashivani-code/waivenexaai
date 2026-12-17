/** A webhook target URL rejected by the URL policy (invalid, insecure, internal or unresolvable). */
export class WebhookUrlError extends Error {
  constructor(
    readonly code: 'WEBHOOK_URL_INVALID' | 'WEBHOOK_URL_INSECURE' | 'WEBHOOK_URL_FORBIDDEN' | 'WEBHOOK_URL_UNRESOLVABLE',
    message: string,
  ) {
    super(message);
  }
}
