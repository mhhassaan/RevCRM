import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiInvalidResponseException, AiNotConfiguredException, AiProviderException, AiTimeoutException } from './ai.errors';
import { AiCompleteOptions, AiMessage, AiProvider } from './ai.provider';

/**
 * DeepSeek chat completions (OpenAI-compatible) through the global fetch.
 * Runs on the server only: the API key never reaches the browser, and it is never logged.
 */
@Injectable()
export class DeepSeekProvider implements AiProvider {
  private readonly logger = new Logger(DeepSeekProvider.name);

  constructor(private config: ConfigService) {}

  get model(): string {
    return this.config.get<string>('DEEPSEEK_MODEL') || 'deepseek-chat';
  }

  async complete(messages: AiMessage[], options: AiCompleteOptions = {}): Promise<string> {
    const apiKey = this.config.get<string>('DEEPSEEK_API_KEY');
    if (!apiKey) throw new AiNotConfiguredException();

    const baseUrl = (this.config.get<string>('DEEPSEEK_BASE_URL') || 'https://api.deepseek.com').replace(/\/+$/, '');
    const timeoutMs = Number(this.config.get('AI_TIMEOUT_MS')) || 20000;

    // Abort the request when the timeout fires
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature: 0.3,
          max_tokens: options.maxTokens ?? 700,
          ...(options.json && { response_format: { type: 'json_object' } }),
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        // Log only the status: the provider body is never echoed to the client
        this.logger.error(`DeepSeek responded with HTTP ${res.status}`);
        throw new AiProviderException();
      }
      const data: any = await res.json().catch(() => null);
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw new AiInvalidResponseException();
      return content;
    } catch (err) {
      if (err instanceof AiProviderException || err instanceof AiInvalidResponseException) throw err;
      if (controller.signal.aborted || (err as Error)?.name === 'AbortError') {
        this.logger.error(`DeepSeek request timed out after ${timeoutMs}ms`);
        throw new AiTimeoutException();
      }
      this.logger.error(`DeepSeek request failed: ${(err as Error)?.message ?? 'unknown error'}`);
      throw new AiProviderException();
    } finally {
      clearTimeout(timer);
    }
  }
}
