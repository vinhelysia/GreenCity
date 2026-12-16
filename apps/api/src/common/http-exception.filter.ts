import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { getRequestId } from './request-id';

function getHttpErrorStatus(exception: unknown): {
  status: number;
  type?: string;
  message?: string;
} | null {
  if (!exception || typeof exception !== 'object') return null;
  const err = exception as {
    status?: unknown;
    statusCode?: unknown;
    type?: unknown;
    message?: unknown;
  };
  const rawStatus =
    typeof err.status === 'number'
      ? err.status
      : typeof err.statusCode === 'number'
        ? err.statusCode
        : null;
  if (
    rawStatus === null ||
    !Number.isInteger(rawStatus) ||
    rawStatus < 400 ||
    rawStatus > 499
  ) {
    return null;
  }
  return {
    status: rawStatus,
    type: typeof err.type === 'string' ? err.type : undefined,
    message: typeof err.message === 'string' ? err.message : undefined,
  };
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    if (res.headersSent) return;
    const req = ctx.getRequest<Request>();
    const requestId = getRequestId(req);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Internal server error';
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
        code = HttpStatus[status] ?? 'HTTP_ERROR';
      } else if (body && typeof body === 'object') {
        const obj = body as Record<string, unknown>;
        message =
          typeof obj.message === 'string'
            ? obj.message
            : Array.isArray(obj.message)
              ? obj.message.join('; ')
              : exception.message;
        code =
          typeof obj.code === 'string'
            ? obj.code
            : typeof obj.error === 'string'
              ? obj.error
              : (HttpStatus[status] ?? 'HTTP_ERROR');
        if (obj.details !== undefined) details = obj.details;
        if (status === HttpStatus.PAYLOAD_TOO_LARGE) {
          code = 'FILE_TOO_LARGE';
          message = 'Uploaded file is too large';
        }
      }
    } else {
      const httpErr = getHttpErrorStatus(exception);
      if (httpErr) {
        status = httpErr.status;
        if (httpErr.type === 'entity.parse.failed') {
          status = HttpStatus.BAD_REQUEST;
          code = 'INVALID_JSON';
          message = 'Malformed JSON request body';
        } else if (
          httpErr.type === 'entity.too.large' ||
          httpErr.status === HttpStatus.PAYLOAD_TOO_LARGE
        ) {
          status = HttpStatus.PAYLOAD_TOO_LARGE;
          code = 'FILE_TOO_LARGE';
          message = 'Request body is too large';
        } else {
          code = 'BAD_REQUEST';
          message = httpErr.message || 'Bad request';
        }
      } else if (exception instanceof Error) {
        this.logger.error(
          `Unhandled error requestId=${requestId}: ${exception.message}`,
          exception.stack,
        );
      }
    }

    res.status(status).json({
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
        requestId,
      },
    });
  }
}
