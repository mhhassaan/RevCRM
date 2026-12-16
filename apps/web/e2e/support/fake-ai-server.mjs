// Tiny OpenAI-compatible server used instead of DeepSeek in the browser tests.
// POST /chat/completions -> a canned reply: an email draft when the system prompt is the drafting
// prompt, otherwise a lead summary. Nothing here ever leaves the machine.
import http from 'node:http';

const port = Number(process.env.FAKE_AI_PORT ?? 4555);

export const SUMMARY = {
  summary: 'Fake summary: the lead asked about pricing and wants a demo next week.',
  followUps: ['Send the pricing sheet', 'Book the demo call'],
};
export const EMAIL = {
  subject: 'Fake subject: following up on our call',
  body: 'Hello,\n\nThis is a canned email body from the fake provider.\n\nBest,\nSara',
};

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200).end('ok');
    return;
  }
  if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
    res.writeHead(404).end();
    return;
  }
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    let drafting = false;
    try {
      const body = JSON.parse(raw);
      drafting = String(body.messages?.[0]?.content ?? '').includes('drafts emails');
    } catch {
      /* canned summary */
    }
    const content = JSON.stringify(drafting ? EMAIL : SUMMARY);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: 'fake-1', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }] }));
  });
});
server.listen(port, '127.0.0.1', () => console.log(`fake AI provider on http://127.0.0.1:${port}`));
