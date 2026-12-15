import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiResponse } from '@nestjs/swagger';

/** Body of every error response (see AllExceptionsFilter). Used only for Swagger documentation. */
export class ErrorResponseDto {
  @ApiProperty({ example: 404 }) statusCode: number;
  @ApiProperty({ example: 'Not Found' }) error: string;
  @ApiProperty({
    description: 'A message, or a list of validation messages for 400 responses',
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Lead not found',
  })
  message: string | string[];
  @ApiProperty({ example: '/api/leads/6f9c0a3e-...' }) path: string;
  @ApiProperty({ example: '2026-01-15T10:00:00.000Z' }) timestamp: string;
}

const DESCRIPTIONS: Record<number, string> = {
  400: 'Validation failed (unknown/invalid fields, bad id, bad query)',
  401: 'Not signed in, token invalid/expired, or user deactivated',
  403: 'Signed in but not allowed (wrong role, or not the creator of a shared record)',
  404: 'Not found (also returned for records owned by someone else)',
  409: 'Conflict (unique value already exists)',
  429: 'Too many requests (rate limit exceeded; see the Retry-After header)',
};

/** Documents the standard error body for the given HTTP statuses. */
export const ApiErrors = (...statuses: number[]) =>
  applyDecorators(...statuses.map((s) => ApiResponse({ status: s, description: DESCRIPTIONS[s], type: ErrorResponseDto })));
