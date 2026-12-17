/** A provider call failed: network error, timeout or non-2xx response (`status` null when unreachable). */
export class IntegrationHttpError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}
