import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = 'Internal Server Error';
    let detail = 'An unexpected error occurred processing your request.';
    let invalidParams: any = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      title = exception.name || 'HTTP Error';
      const res = exception.getResponse();
      if (typeof res === 'string') {
        detail = res;
      } else if (typeof res === 'object' && res !== null) {
        detail = (res as any).message || (res as any).error || detail;
        if (Array.isArray((res as any).message)) {
          detail = 'Validation failed for one or more fields.';
          invalidParams = (res as any).message;
        }
      }
    } else if (exception instanceof Error) {
      detail = exception.message;
    }

    const problemDetails = {
      type: `https://pinpilot.internal/errors/${title.toUpperCase().replace(/\s+/g, '_')}`,
      title,
      status,
      detail,
      instance: request.url,
      invalidParams,
      timestamp: new Date().toISOString(),
    };

    response.setHeader('Content-Type', 'application/problem+json');
    response.status(status).json(problemDetails);
  }
}
