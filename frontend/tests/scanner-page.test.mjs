import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { load, primitives } from './view-harness.mjs';

test('scanner gates the private workspace behind an admin session', () => {
  for (const allowed of [false, true]) {
    let mounts = 0;
    const page = load('../src/app/scanner/page.tsx', { ...primitives,
      react: React,
      '@/lib/hooks/use-private-market': { usePrivateMarket: () => ({ allowed, sessionKey: 'admin:100' }) },
      '@/components/scanner/scanner-workspace': { ScannerWorkspace: () => { mounts++; return React.createElement('p', null, 'RSI_TRACKER'); } },
    });
    const html = renderToStaticMarkup(React.createElement(page.default));
    assert.equal(mounts, allowed ? 1 : 0);
    assert.equal(html.includes('RSI_TRACKER'), allowed);
    assert.ok(!/COMBO|HUNTER|Sinyal Geçmişi|scanHistory/.test(html));
    if (!allowed) assert.ok(html.includes('/login?next=%2Fscanner'));
  }
});

test('symbol requests forward cancellation to the correct market endpoint', async () => {
  const requests = [];
  const api = load('../src/lib/api/ops-api.ts', {
    './core': { API_BASE_URL: '/api', fetchApi: (url, options) => { requests.push([url, options]); return Promise.resolve({ symbols: [], count: 0 }); } },
  });
  const signal = new AbortController().signal;
  await api.fetchBistSymbols(signal);
  await api.fetchCryptoSymbols(signal);
  assert.deepEqual(requests.map(([url]) => url), ['/api/symbols/bist', '/api/symbols/crypto']);
  assert.ok(requests.every(([, options]) => options.signal === signal));
});
