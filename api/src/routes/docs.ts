import { Router, static as serveStatic } from 'express';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import swaggerUi from 'swagger-ui-dist';
import YAML from 'yaml';

// openapi.yaml ada satu tingkat di atas src/ dan dist/, jadi jalur ini sama saat dev maupun build.
const SPEC = path.resolve(__dirname, '../../openapi.yaml');

const page = `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ChàngXué API</title><link rel="stylesheet" href="assets/swagger-ui.css"></head>
<body><div id="ui"></div>
<script src="assets/swagger-ui-bundle.js"></script>
<script>window.ui = SwaggerUIBundle({ url: 'openapi.json', dom_id: '#ui', deepLinking: true, tryItOutEnabled: true });</script>
</body></html>`;

export const docs = Router();
// Aset dari paket swagger-ui-dist (tanpa CDN, jalan di cluster tanpa internet).
docs.use('/assets', serveStatic(swaggerUi.getAbsoluteFSPath()));
docs.get('/openapi.json', (_req, res) => res.json(YAML.parse(readFileSync(SPEC, 'utf8'))));
// Alamat relatif + garis miring penutup: tetap benar di belakang Ingress dengan prefix (/api/docs/).
docs.get('/', (req, res) => {
  const path = req.originalUrl.split('?')[0];
  if (!path.endsWith('/')) return res.redirect(301, `${path.split('/').pop()}/`);
  res.type('html').send(page);
});
