import { STATUS_CODES } from 'node:http';

/** What the client is told: text, a list of messages, or an object with `message`, `code` and `details`. */
export type ExceptionResponse = string | string[] | object;

/**
 * An error with an HTTP status. Services throw one of the subclasses below; the error middleware
 * turns it into the response body. Anything else that is thrown becomes a 500 without details.
 */
export class HttpException extends Error {
  constructor(
    private readonly response: ExceptionResponse,
    private readonly status: number,
    options?: ErrorOptions,
  ) {
    super(messageOf(response) ?? STATUS_CODES[status] ?? 'Error', options);
    this.name = new.target.name;
  }

  getStatus(): number {
    return this.status;
  }

  getResponse(): string | object {
    const { response, status } = this;
    if (typeof response !== 'string' && !Array.isArray(response)) return response;
    return { message: response, error: STATUS_CODES[status], statusCode: status };
  }
}

function messageOf(response: ExceptionResponse): string | null {
  if (typeof response === 'string') return response;
  const message = (response as { message?: unknown }).message;
  return typeof message === 'string' ? message : null;
}

export class BadRequestException extends HttpException {
  constructor(response: ExceptionResponse = 'Bad Request', options?: ErrorOptions) {
    super(response, 400, options);
  }
}
/** 400 with one message per broken rule, and the field each belongs to. */
export class ValidationException extends BadRequestException {
  constructor(readonly fields: { field: string; message: string }[]) {
    super(fields.map((f) => f.message));
  }
}
export class UnauthorizedException extends HttpException {
  constructor(response: ExceptionResponse = 'Unauthorized', options?: ErrorOptions) {
    super(response, 401, options);
  }
}
export class ForbiddenException extends HttpException {
  constructor(response: ExceptionResponse = 'Forbidden', options?: ErrorOptions) {
    super(response, 403, options);
  }
}
export class NotFoundException extends HttpException {
  constructor(response: ExceptionResponse = 'Not Found', options?: ErrorOptions) {
    super(response, 404, options);
  }
}
export class ConflictException extends HttpException {
  constructor(response: ExceptionResponse = 'Conflict', options?: ErrorOptions) {
    super(response, 409, options);
  }
}
export class GoneException extends HttpException {
  constructor(response: ExceptionResponse = 'Gone', options?: ErrorOptions) {
    super(response, 410, options);
  }
}
export class PayloadTooLargeException extends HttpException {
  constructor(response: ExceptionResponse = 'Payload Too Large', options?: ErrorOptions) {
    super(response, 413, options);
  }
}
export class UnsupportedMediaTypeException extends HttpException {
  constructor(response: ExceptionResponse = 'Unsupported Media Type', options?: ErrorOptions) {
    super(response, 415, options);
  }
}
export class TooManyRequestsException extends HttpException {
  constructor(response: ExceptionResponse = 'Too Many Requests', options?: ErrorOptions) {
    super(response, 429, options);
  }
}
export class BadGatewayException extends HttpException {
  constructor(response: ExceptionResponse = 'Bad Gateway', options?: ErrorOptions) {
    super(response, 502, options);
  }
}
export class ServiceUnavailableException extends HttpException {
  constructor(response: ExceptionResponse = 'Service Unavailable', options?: ErrorOptions) {
    super(response, 503, options);
  }
}
