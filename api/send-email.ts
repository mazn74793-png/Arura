import type { IncomingMessage, ServerResponse } from 'node:http';
import { getEmailStatus, handleSendEmailRequest } from './_emailService.ts';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status(code: number): VercelResponse;
  json(body: unknown): void;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') {
    res.status(200).json(getEmailStatus());
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }

  try {
    let parsedBody = req.body;
    if (typeof parsedBody === 'string') {
      parsedBody = JSON.parse(parsedBody);
    }

    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

    const result = await handleSendEmailRequest(parsedBody, authHeader, originHeader);
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error('Vercel email handler error:', error);
    res.status(500).json({ ok: false, error: 'Failed to process email request.' });
  }
}
