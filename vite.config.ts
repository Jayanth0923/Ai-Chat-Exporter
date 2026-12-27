import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleShareProxyRequest } from './server/shareProxy.ts';
import { handlePdfExportRequest } from './server/pdfExporter.ts';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'ai-chat-expoter-api',
      configureServer(server) {
        server.middlewares.use(handleShareProxyRequest);
        server.middlewares.use(handlePdfExportRequest);
      },
      configurePreviewServer(server) {
        server.middlewares.use(handleShareProxyRequest);
        server.middlewares.use(handlePdfExportRequest);
      },
    },
  ],
  build: {
    target: 'es2020',
  },
});
