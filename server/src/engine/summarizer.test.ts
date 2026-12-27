import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../db/client.js', () => ({ query: vi.fn() }));

import { Summarizer } from './summarizer.js';

type Internals = { callAI(alerts: object[]): Promise<string | null> };

describe('Summarizer AI request', () => {
  let server: Server;
  let url = '';
  let bodies: Record<string, unknown>[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        bodies.push(JSON.parse(raw));
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message: { content: ' Disk is full ' } }] }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/chat/completions`;
  });
  afterAll(() => server.close());
  beforeEach(() => {
    bodies = [];
  });

  const summarizer = (extra: object) =>
    new Summarizer({
      enabled: true, provider: 'openai', api_url: url, api_key: 'test-key', model: 'gpt-6-luna',
      max_calls_per_hour: 10, batch_window_ms: 1, cooldown_per_server_ms: 1, ...extra,
    }) as unknown as Internals;

  it('sends the configured model and reasoning effort', async () => {
    expect(await summarizer({ reasoning_effort: 'low' }).callAI([{ severity: 'warning' }])).toBe('Disk is full');
    expect(bodies[0]).toMatchObject({ model: 'gpt-6-luna', reasoning_effort: 'low' });
  });

  it('leaves reasoning effort out when it is not configured', async () => {
    await summarizer({ model: 'other-model' }).callAI([]);
    expect(bodies[0]).toMatchObject({ model: 'other-model' });
    expect(bodies[0]).not.toHaveProperty('reasoning_effort');
  });
});
