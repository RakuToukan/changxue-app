import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { docs } from '../src/routes/docs';

test('/docs menyajikan halaman, spec OpenAPI, dan aset Swagger UI', async () => {
  const app = express().use('/docs', docs);
  const srv = app.listen(0);
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  try {
    assert.match(await (await fetch(`${base}/docs`)).text(), /SwaggerUIBundle/);
    const spec: any = await (await fetch(`${base}/docs/openapi.json`)).json();
    assert.equal(spec.openapi, '3.0.3');
    for (const p of ['/songs/import', '/jobs/{id}', '/songs/{id}/retranslate', '/study/review', '/translate/line', '/readyz', '/metrics']) assert.ok(spec.paths[p], p);
    assert.equal((await fetch(`${base}/docs/assets/swagger-ui-bundle.js`)).status, 200);
  } finally { srv.close(); }
});
