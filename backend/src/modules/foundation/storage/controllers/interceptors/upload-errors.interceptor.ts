import { CallHandler, ExecutionContext, Injectable, NestInterceptor, PayloadTooLargeException } from '@nestjs/common';
import { catchError, type Observable } from 'rxjs';
import { fileTooLarge, StorageService } from '#modules/foundation/storage/services/storage.service.js';

/** Gives multer's size-limit error the module's error code and limit. */
@Injectable()
export class UploadErrorsInterceptor implements NestInterceptor {
  constructor(private readonly storage: StorageService) {}

  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((err: unknown) => {
        if (err instanceof PayloadTooLargeException && !(err.getResponse() as { code?: string })?.code) {
          throw fileTooLarge(this.storage.maxUploadBytes);
        }
        throw err;
      }),
    );
  }
}
