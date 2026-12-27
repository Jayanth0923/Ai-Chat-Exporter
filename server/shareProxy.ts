import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchChatGptShare } from './shareCore.ts';

export {
  validateChatGptShareUrl,
  detectBlockPage,
  extractConversationFromShareHtml,
  fetchChatGptShare,
  type ShareFetchSuccess,
  type ShareFetchFailure,
  type ShareFetchResult,
} from './shareCore.ts';

export function handleShareProxyRequest(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const reqUrl = req.url || '';
  if (!reqUrl.startsWith('/api/fetch-share')) {
    next();
    return;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, code: 'INVALID_URL', message: 'Use GET /api/fetch-share?url=...' }));
    return;
  }

  const parsed = new URL(reqUrl, 'http://localhost');
  const targetUrl = parsed.searchParams.get('url') || '';

  fetchChatGptShare(targetUrl)
    .then((result) => {
      res.statusCode = result.ok ? 200 : result.status;
      res.end(JSON.stringify(result));
    })
    .catch((err) => {
      res.statusCode = 500;
      res.end(
        JSON.stringify({
          ok: false,
          code: 'NETWORK_ERROR',
          message: err instanceof Error ? err.message : 'Unexpected proxy error.',
        })
      );
    });
}
