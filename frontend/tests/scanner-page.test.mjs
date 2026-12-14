import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { hooks, load, nodes, primitives, text } from './view-harness.mjs';
const healthModel = load('../src/lib/health-status.ts');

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
    '../health-status': healthModel,
    './core': { API_BASE_URL: '/api', fetchApi: (url, options) => { requests.push([url, options]); return Promise.resolve({ symbols: [], count: 0 }); } },
  });
  const signal = new AbortController().signal;
  await api.fetchBistSymbols(signal);
  await api.fetchCryptoSymbols(signal);
  assert.deepEqual(requests.map(([url]) => url), ['/api/symbols/bist', '/api/symbols/crypto']);
  assert.ok(requests.every(([, options]) => options.signal === signal));
});

test('whole-market scan posts the JSON criteria through the authenticated client with cancellation', async () => {
  const requests = [];
  const api = load('../src/lib/api/ops-api.ts', {
    '../health-status': healthModel,
    './core': { API_BASE_URL: '/api', fetchApi: (url, options) => requests.push([url, options]) },
  });
  const signal = new AbortController().signal;
  const payload = { market: 'Kripto', page: 2, filters: [{ metric: { field: 'rsi', period: '1D' }, minimum: 70 }] };
  await api.fetchMarketScreener(payload, signal);
  assert.equal(requests[0][0], '/api/market/screener');
  assert.equal(requests[0][1].method, 'POST');
  assert.equal(requests[0][1].signal, signal);
  assert.deepEqual(JSON.parse(requests[0][1].body), payload);
});

test('screener applies filters before paging and renders coverage from the server', async () => {
  const state = hooks();
  const tracker = load('../src/lib/rsi-tracker.ts');
  const model = load('../src/lib/market-screener.ts', { './rsi-tracker': tracker });
  const requested = [];
  let query;
  let data;
  let allowed = true;
  const screen = load('../src/components/scanner/market-screener.tsx', { ...primitives,
    react: state.react,
    '@tanstack/react-query': { useQuery: options => { query = options; return { data }; } },
    '@/lib/api/ops-api': { fetchMarketScreener: (request, signal) => requested.push({ request, signal }) },
    '@/lib/hooks/use-private-market': { usePrivateMarket: () => ({ allowed, sessionKey: 'admin:100' }) },
    '@/lib/market-screener': model,
    '@/lib/rsi-tracker': tracker,
  });
  const render = () => { state.reset(); return screen.MarketScreener({ initialMarket: 'Kripto' }); };
  const button = (view, caption) => nodes(view).find(node => node.type === 'button' && text(node) === caption);
  let view = render();
  button(view, 'Koşul ekle').props.onClick();
  view = render();
  nodes(view).find(item => item.type === 'input' && item.props.type === 'number').props.onChange({ target: { value: '70' } });
  view = render();
  nodes(view).find(item => item.type === 'form').props.onSubmit({ preventDefault() {} });
  render();
  const signal = new AbortController().signal;
  await query.queryFn({ signal });
  assert.equal(query.queryKey[1], 'admin:100');
  assert.equal(requested[0].request.market, 'Kripto');
  assert.equal(requested[0].request.filters[0].minimum, 70);
  assert.equal(requested[0].request.filters[0].metric.period, '1D');
  assert.equal(requested[0].signal, signal);
  data = { market: 'Kripto', universe: 60, candidates: 60, matched: 29, coverage: { 'rsi:1D': 32 }, page: 1, pages: 2,
    observed_at: 1000, rows: [{ symbol: 'XYZUSDT', values: { 'rsi:1D': { kind: 'closed', value: 72, as_of: 999, source: 'binance' } } }] };
  view = render();
  assert.match(text(view), /32\/60 veri/);
  assert.match(text(view), /Kapanmış mum/);
  button(view, 'Sonraki').props.onClick();
  render();
  await query.queryFn({ signal });
  assert.equal(requested.at(-1).request.page, 2);
  allowed = false;
  assert.equal(render(), null);
  assert.equal(query.enabled, false);
});
