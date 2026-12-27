import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface PdfExportPayload {
  html: string;
  title?: string;
  filename?: string;
  pageSize?: 'A4' | 'Letter';
  margin?: 'compact' | 'normal' | 'wide';
  showFooter?: boolean;
}

const MARGIN_INCHES: Record<'compact' | 'normal' | 'wide', { top: number; bottom: number; left: number; right: number }> = {
  compact: { top: 0.45, bottom: 0.55, left: 0.42, right: 0.42 },
  normal: { top: 0.65, bottom: 0.72, left: 0.62, right: 0.62 },
  wide: { top: 0.85, bottom: 0.9, left: 0.85, right: 0.85 },
};

function findBrowserExecutable(): string | null {
  const candidates: string[] = [];

  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA || '';
    candidates.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      local ? path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge'
    );
  }

  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeFilename(name?: string): string {
  const cleaned = (name || 'chatgpt-export.pdf')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned || 'chatgpt-export'}.pdf`;
}

/**
 * Send a CDP command over a WebSocket and wait for its matching response id.
 */
function createCdpClient(wsUrl: string) {
  const ws = new WebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  const ready = new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', () => reject(new Error('Failed to connect to headless browser.')), { once: true });
  });

  ws.addEventListener('message', (event) => {
    try {
      const msg = JSON.parse(String(event.data)) as {
        id?: number;
        result?: unknown;
        error?: { message?: string };
      };
      if (msg.id && pending.has(msg.id)) {
        const entry = pending.get(msg.id)!;
        pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(msg.error.message || 'CDP command failed'));
        else entry.resolve(msg.result);
      }
    } catch {
      // ignore malformed messages
    }
  });

  return {
    ready,
    async send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}): Promise<T> {
      await ready;
      const id = nextId++;
      return new Promise<T>((resolve, reject) => {
        pending.set(id, {
          resolve: (v) => resolve(v as T),
          reject,
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    waitForEvent(eventName: string, timeoutMs = 15000): Promise<void> {
      return new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          ws.removeEventListener('message', onMsg);
          resolve();
        }, timeoutMs);
        function onMsg(event: MessageEvent) {
          try {
            const msg = JSON.parse(String(event.data)) as { method?: string };
            if (msg.method === eventName) {
              clearTimeout(timer);
              ws.removeEventListener('message', onMsg);
              resolve();
            }
          } catch {
            // ignore
          }
        }
        ws.addEventListener('message', onMsg);
      });
    },
    close() {
      try {
        ws.close();
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Render an HTML document to a real vector PDF buffer using installed headless Chrome/Edge via CDP.
 */
export async function renderHtmlToPdfBuffer(payload: PdfExportPayload): Promise<Buffer> {
  const browserPath = findBrowserExecutable();
  if (!browserPath) {
    throw new Error('No local Chrome or Edge installation was found for direct PDF generation.');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aichatexp-pdf-'));
  const htmlPath = path.join(tmpDir, 'document.html');
  fs.writeFileSync(htmlPath, payload.html, 'utf8');

  const userDataDir = path.join(tmpDir, 'profile');
  fs.mkdirSync(userDataDir, { recursive: true });

  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-default-apps',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];

  const proc = spawn(browserPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });

  let cdp: ReturnType<typeof createCdpClient> | null = null;
  try {
    // Wait for DevTools WebSocket endpoint printed to stderr
    const wsUrl = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timed out starting headless browser for PDF export.'));
      }, 15000);
      let buffer = '';
      proc.stderr.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const m = buffer.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m?.[1]) {
          clearTimeout(timeout);
          resolve(m[1]);
        }
      });
      proc.once('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
      proc.once('exit', (code) => {
        if (!buffer.includes('DevTools listening on')) {
          clearTimeout(timeout);
          reject(new Error(`Headless browser exited early (code ${code ?? 'unknown'}).`));
        }
      });
    });

    cdp = createCdpClient(wsUrl);
    await cdp.ready;

    // Create a clean target tab
    const { targetId } = await cdp.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
    const parsedWs = new URL(wsUrl);
    const pageWsUrl = `ws://${parsedWs.host}/devtools/page/${targetId}`;
    cdp.close();

    cdp = createCdpClient(pageWsUrl);
    await cdp.ready;
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setEmulatedMedia', { media: 'print' });

    // Load the local HTML file and wait for loadEventFired
    const fileUrl = `file:///${htmlPath.replace(/\\/g, '/').replace(/^\/+/, '')}`;
    const loadDone = cdp.waitForEvent('Page.loadEventFired', 15000);
    await cdp.send('Page.navigate', { url: fileUrl });
    await loadDone;

    // Ensure web fonts & layout settle briefly
    await cdp.send('Runtime.evaluate', {
      expression: 'document.fonts ? document.fonts.ready.then(() => true) : Promise.resolve(true)',
      awaitPromise: true,
    });

    const pageSize = payload.pageSize === 'Letter' ? { w: 8.5, h: 11 } : { w: 8.27, h: 11.69 };
    const margins = MARGIN_INCHES[payload.margin || 'normal'];
    const showFooter = payload.showFooter !== false;
    const safeTitle = escapeHtml((payload.title || '').slice(0, 70));

    const footerTemplate = showFooter
      ? `<div style="width:100%;font-family:Inter,Arial,sans-serif;font-size:8.5px;color:#4B5563;padding:0 14mm;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;border-top:0.5pt solid #E5E7EB;padding-top:4px;box-sizing:border-box;">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${safeTitle}</span>
          <span style="font-weight:600;color:#111827;text-align:center;white-space:nowrap;">Developed by FerryPot Studio</span>
          <span style="text-align:right;white-space:nowrap;">Page <span class="pageNumber"></span> / <span class="totalPages"></span></span>
        </div>`
      : '<div></div>';

    const result = await cdp.send<{ data: string }>('Page.printToPDF', {
      printBackground: true,
      paperWidth: pageSize.w,
      paperHeight: pageSize.h,
      marginTop: margins.top,
      marginBottom: margins.bottom,
      marginLeft: margins.left,
      marginRight: margins.right,
      displayHeaderFooter: showFooter,
      headerTemplate: '<div></div>',
      footerTemplate,
      preferCSSPageSize: false,
    });

    return Buffer.from(result.data, 'base64');
  } finally {
    cdp?.close();
    try {
      proc.kill();
    } catch {
      // ignore
    }
    // Clean temp folder asynchronously so Windows releases file locks gracefully
    setTimeout(() => {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }, 500);
  }
}

function readJsonBody(req: IncomingMessage): Promise<PdfExportPayload> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const MAX = 25 * 1024 * 1024; // 25 MB max (supports chats with embedded images)
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX) {
        reject(new Error('Document payload is too large to render as PDF.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as PdfExportPayload);
      } catch {
        reject(new Error('Invalid JSON payload for PDF export.'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Vite / Connect middleware for `POST /api/export-pdf`.
 */
export function handlePdfExportRequest(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const reqUrl = req.url || '';
  if (!reqUrl.startsWith('/api/export-pdf')) {
    next();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, message: 'Use POST /api/export-pdf' }));
    return;
  }

  readJsonBody(req)
    .then(async (payload) => {
      if (!payload || typeof payload.html !== 'string' || !payload.html.trim()) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, message: 'Missing HTML document content.' }));
        return;
      }

      const pdfBuffer = await renderHtmlToPdfBuffer(payload);
      const filename = sanitizeFilename(payload.filename);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.end(pdfBuffer);
    })
    .catch((err) => {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          ok: false,
          message: err instanceof Error ? err.message : 'PDF generation failed.',
        })
      );
    });
}
