import { BadGatewayException, GatewayTimeoutException, ServiceUnavailableException } from '@nestjs/common';

/** Custom exceptions: the global filter turns them into the usual consistent error body. */
export class AiNotConfiguredException extends ServiceUnavailableException {
  constructor() { super('AI assistant is not configured'); }
}
export class AiTimeoutException extends GatewayTimeoutException {
  constructor() { super('AI provider timed out'); }
}
export class AiProviderException extends BadGatewayException {
  constructor() { super('AI provider error'); }
}
export class AiInvalidResponseException extends BadGatewayException {
  constructor() { super('AI returned an invalid response'); }
}
