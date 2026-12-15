export interface AiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiCompleteOptions {
  /** Ask the model for a JSON object. */
  json?: boolean;
  maxTokens?: number;
}

/** Anything that can answer a chat prompt. Swap or mock it without touching AiService. */
export interface AiProvider {
  /** Model name, returned to the UI so users can see what produced the text. */
  readonly model: string;
  complete(messages: AiMessage[], options?: AiCompleteOptions): Promise<string>;
}

/** DI token (an interface has no runtime value). Tests use app.overrideProvider(AI_PROVIDER). */
export const AI_PROVIDER = 'AI_PROVIDER';
