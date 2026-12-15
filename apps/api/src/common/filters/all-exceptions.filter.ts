import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found',
  409: 'Conflict', 413: 'Payload Too Large', 429: 'Too Many Requests', 500: 'Internal Server Error',
  502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
};

/** Turns every error into { statusCode, error, message, path, timestamp }. Never leaks stack traces. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let report: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      message = typeof body === 'string' ? body : ((body as any).message ?? exception.message);
      // CSV import failures carry the full row-level report next to the message
      if (typeof body === 'object' && (body as any).report) report = (body as any).report;
    } else if ((exception as { type?: string })?.type === 'entity.too.large') {
      // body-parser's "payload too large" is not an HttpException; without this it would be a 500
      status = 413;
      message = 'The request body is too large';
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      // Map well-known Prisma codes to proper HTTP statuses
      if (exception.code === 'P2025') { status = 404; message = 'Record not found'; }
      else if (exception.code === 'P2002') { status = 409; message = 'A record with these unique values already exists'; }
      else if (exception.code === 'P2003') { status = 400; message = 'Related record does not exist or is still in use'; }
      else this.logger.error(`Unhandled Prisma error ${exception.code}`, exception.stack);
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }

    res.status(status).json({
      statusCode: status,
      error: STATUS_TEXT[status] ?? 'Error',
      message,
      ...(report !== undefined && { report }),
      path: req.originalUrl?.split('?')[0] ?? req.url,
      timestamp: new Date().toISOString(),
    });
  }
}
