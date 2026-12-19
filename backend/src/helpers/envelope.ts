import type { Response } from 'express';

/** Success body of the /api endpoints: `{ success, message, data, token?, refreshToken? }`. */
export interface SuccessBody<T> {
  success: true;
  message: string;
  data: T;
  token?: string;
  refreshToken?: string;
}

export interface FieldError {
  field?: string;
  message: string;
}

/** Error body of the /api endpoints. `code` and `requestId` help clients and support. */
export interface FailureBody {
  success: false;
  message: string;
  errors: FieldError[];
  code?: string;
  details?: Record<string, unknown>;
  requestId: string | null;
}

export function success<T>(res: Response, status: number, message: string, data: T, tokens: { token?: string; refreshToken?: string } = {}): void {
  res.status(status).json({ success: true, message, data, ...tokens } satisfies SuccessBody<T>);
}
