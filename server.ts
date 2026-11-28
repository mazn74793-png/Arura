import express from 'express';
import path from 'node:path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { getEmailStatus, handleSendEmailRequest } from './api/_emailService.ts';

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/send-email', (_req, res) => {
    res.status(200).json(getEmailStatus());
  });

  app.post('/api/send-email', async (req, res) => {
    try {
      const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
      const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      const result = await handleSendEmailRequest(req.body, authHeader, originHeader);
      res.status(result.status).json(result.body);
    } catch (error) {
      console.error('Express email route error:', error);
      res.status(500).json({ ok: false, error: 'Failed to process email request.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
