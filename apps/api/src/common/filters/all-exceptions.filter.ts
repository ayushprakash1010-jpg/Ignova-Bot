import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/node';
import {
  GoogleGenerativeAIError,
  GoogleGenerativeAIFetchError,
} from '@google/generative-ai';

/** What an editor can do about a failed Gemini call. The details are in the log. */
function geminiFailure(error: GoogleGenerativeAIError): string {
  const status =
    error instanceof GoogleGenerativeAIFetchError ? error.status : undefined;
  if (status === 429) {
    return "Gemini's free quota is used up for now. Try again in a few minutes.";
  }
  if (status && status >= 400 && status < 500) {
    return `Gemini refused the request (${status}). Check GEMINI_API_KEY and the model names on the API.`;
  }
  return "Gemini didn't give a usable answer. Try again in a minute.";
}

/** Prisma's own messages show table names and source code. The log has them. */
const DATABASE_FAILURE = 'The database could not complete this request.';

/** Database errors that have an answer for the caller. */
const DATABASE_ANSWERS: Record<string, [HttpStatus, string]> = {
  P2002: [HttpStatus.CONFLICT, 'This already exists.'],
  P2023: [HttpStatus.BAD_REQUEST, 'The id in this address is not valid.'],
  P2025: [HttpStatus.NOT_FOUND, 'Not found. It may have been deleted.'],
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | object = 'Internal server error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      message = exception.getResponse();
    } else if (exception instanceof Error) {
      if (exception instanceof Prisma.PrismaClientKnownRequestError) {
        [status, message] = DATABASE_ANSWERS[exception.code] ?? [
          status,
          DATABASE_FAILURE,
        ];
      } else if (exception.name.startsWith('PrismaClient')) {
        message = DATABASE_FAILURE;
      } else if (exception instanceof GoogleGenerativeAIError) {
        status = HttpStatus.SERVICE_UNAVAILABLE;
        message = geminiFailure(exception);
      } else {
        message = exception.message;
      }
      this.logger.error(`[${request.method}] ${request.url}`, exception.stack);
      Sentry.captureException(exception);
    } else {
      this.logger.error(`[${request.method}] ${request.url}`, exception);
      Sentry.captureException(exception);
    }

    response.status(status).json({
      error:
        typeof message === 'string'
          ? message
          : (message as any).message || message,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
