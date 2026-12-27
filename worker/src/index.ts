import { fetchChatGptShare } from '../../server/shareCore.ts';

const ALLOWED_ORIGINS = new Set([
  'https://aichatexporter.ferrypot.in',
  'https://chatfolio-ferrypot.web.app',
  'https://chatfolio-ferrypot.firebaseapp.com',
  'http://localhost:5173',
  'http://localhost:4173',
]);

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://aichatexporter.ferrypot.in';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const cors = corsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/health' || url.pathname === '/') {
      return new Response(JSON.stringify({ ok: true, service: 'ai-chat-exporter-share-proxy' }), {
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    if (url.pathname !== '/api/fetch-share') {
      return new Response(JSON.stringify({ ok: false, message: 'Not found' }), {
        status: 404,
        headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    if (request.method !== 'GET') {
      return new Response(JSON.stringify({ ok: false, code: 'INVALID_URL', message: 'Use GET /api/fetch-share?url=...' }), {
        status: 405,
        headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
      });
    }

    const targetUrl = url.searchParams.get('url') || '';
    const result = await fetchChatGptShare(targetUrl);

    return new Response(JSON.stringify(result), {
      status: result.ok ? 200 : result.status,
      headers: {
        ...cors,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  },
};
