import { ConfigService } from '@nestjs/config';
import { AiInvalidResponseException, AiNotConfiguredException, AiProviderException, AiTimeoutException } from './ai.errors';
import { DeepSeekProvider } from './deepseek.provider';

const make = (env: Record<string, string> = {}) =>
  new DeepSeekProvider({ get: (k: string) => ({ DEEPSEEK_API_KEY: 'k-secret', DEEPSEEK_BASE_URL: 'http://ai.test/', ...env })[k] } as unknown as ConfigService);
const ok = (content: unknown) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const messages = [{ role: 'user' as const, content: 'hi' }];

describe('DeepSeekProvider', () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;
  beforeEach(() => { fetchMock = jest.fn(); global.fetch = fetchMock as any; });
  afterEach(() => { global.fetch = realFetch; });

  it('sends an OpenAI-style request and returns the content', async () => {
    fetchMock.mockResolvedValue(ok('hello'));
    expect(await make().complete(messages, { json: true })).toBe('hello');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://ai.test/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer k-secret');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: 'deepseek-chat', temperature: 0.3, response_format: { type: 'json_object' }, messages });
  });

  it('omits response_format when JSON is not requested', async () => {
    fetchMock.mockResolvedValue(ok('x'));
    await make().complete(messages);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).response_format).toBeUndefined();
  });

  it('missing key -> not configured (503), without calling fetch', async () => {
    await expect(make({ DEEPSEEK_API_KEY: '' }).complete(messages)).rejects.toBeInstanceOf(AiNotConfiguredException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('non-2xx -> provider error (502) that does not leak the body', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'secret-detail' }), text: async () => 'secret-detail' });
    const err = await make().complete(messages).catch((e) => e);
    expect(err).toBeInstanceOf(AiProviderException);
    expect(err.getStatus()).toBe(502);
    expect(JSON.stringify(err.getResponse())).not.toContain('secret');
  });

  it('network error -> provider error (502)', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(make().complete(messages)).rejects.toBeInstanceOf(AiProviderException);
  });

  it('timeout -> 504', async () => {
    // A fetch that never resolves but rejects when aborted, like the real one
    fetchMock.mockImplementation((_u: string, init: any) => new Promise((_res, rej) => {
      init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }));
    const err = await make({ AI_TIMEOUT_MS: '20' }).complete(messages).catch((e) => e);
    expect(err).toBeInstanceOf(AiTimeoutException);
    expect(err.getStatus()).toBe(504);
  });

  it.each([[''], ['   '], [null], [undefined]])('empty content %p -> invalid response', async (content) => {
    fetchMock.mockResolvedValue(ok(content));
    await expect(make().complete(messages)).rejects.toBeInstanceOf(AiInvalidResponseException);
  });

  it('no choices / bad JSON body -> invalid response', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    await expect(make().complete(messages)).rejects.toBeInstanceOf(AiInvalidResponseException);
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => { throw new Error('bad'); } });
    await expect(make().complete(messages)).rejects.toBeInstanceOf(AiInvalidResponseException);
  });
});
