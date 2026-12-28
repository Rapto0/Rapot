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
    './symbol-summary': { SymbolSummary: 'dialog', FlashPrice: 'span' },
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
  nodes(view).find(node => node.type === 'button' && text(node).startsWith('Fiyat')).props.onClick();
  view = render();
  assert.equal(query.queryKey[2].sort.field, 'price');
  assert.equal(query.queryKey[2].page, 1);
  nodes(view).find(node => node.type === 'button' && text(node).startsWith('Fiyat')).props.onClick();
  view = render();
  assert.equal(query.queryKey[2].descending, true);
  button(view, 'XYZUSDT').props.onClick();
  assert.equal(nodes(render()).find(node => node.type === 'dialog').props.symbol, 'XYZUSDT');
  allowed = false;
  assert.equal(render(), null);
  assert.equal(query.enabled, false);
});


test('BIST selector offers all RSI periods but only published EMA or strategy periods', () => {
  const tracker = load('../src/lib/rsi-tracker.ts');
  const model = load('../src/lib/market-screener.ts', { './rsi-tracker': tracker });
  assert.deepEqual(Array.from(model.screenerPeriods('rsi', 'BIST')), Array.from(tracker.ALL_RSI_COLUMNS));
  for (const field of ['combo_buy', 'hunter_top', 'ema20', 'ema_trend']) {
    assert.deepEqual(Array.from(model.screenerPeriods(field, 'BIST')), ['1D','1W','1M']);
    assert.ok(model.screenerPeriods(field, 'Kripto').includes('15m'));
  }
});

test('symbol summary preserves market context, sends one revision-protected list update, and draws actual candles', async () => {
  const state = hooks(), requests = [], invalidated = [], calls = [];
  const tracker = load('../src/lib/rsi-tracker.ts');
  const list = { id:'personal', name:'Takip', revision:7, symbols:[{symbol:'AAA',market_type:'BIST'}] };
  const candles = [{time:'2026-12-24',open:12,close:13,high:14,low:11}, {time:'2026-12-25',open:13,close:12,high:15,low:10}];
  const summary = load('../src/components/scanner/symbol-summary.tsx', { ...primitives,
    react: state.react,
    '@/lib/rsi-tracker':tracker,
    '@/lib/api/advanced-alarms-api': { saveServerWatchlist: (...args) => calls.push(args) },
    '@/lib/api/market-api': { fetchCandles: (...args) => calls.push(args) },
    '@/lib/api/ops-api': { fetchRsiSnapshot: (...args) => calls.push(args) },
    '@/lib/hooks/use-private-market': {usePrivateMarket:()=>({allowed:true,sessionKey:'owner'})},
    '@/lib/hooks/use-price-title': {usePriceTitle(){}},
    '@tanstack/react-query': {
      useQueryClient: () => ({invalidateQueries: item => invalidated.push(item.queryKey[0])}),
      useMutation: opts => ({mutate:async () => {await opts.mutationFn(); await opts.onSuccess();}}),
      useQuery: opts => {
        requests.push(opts);
        if (opts.queryKey[0] === 'scanner-mini') return {data:{candles}};
        if (opts.queryKey[0] === 'scanner-summary') return {data:{rows:{DOAS:{cells:{'3D':{value:23.93,status:'ready'}}}}}};
        return {data:{watchlists:[list]}};
      },
    },
  }, '\nconst window = {crypto:{randomUUID:()=>"summary-123456789"}};');
  const render = () => {state.reset(); return summary.SymbolSummary({symbol:'DOAS', market:'BIST', onDismiss(){}});};
  const view = render();
  assert.equal(nodes(view).filter(n=>n.type==='dt').length, 16);
  assert.match(text(view), /23,93/);
  const links = nodes(view).filter(n=>n.type==='a').map(n=>n.props.href);
  assert.deepEqual(links, ['/chart?symbol=DOAS&market=BIST','/alarms?symbol=DOAS&market=BIST','/ai?symbol=DOAS&market=BIST']);
  const signal = new AbortController().signal;
  await requests[0].queryFn({signal}); await requests[1].queryFn({signal});
  assert.equal(calls[0][0],'DOAS'); assert.equal(calls[0][4].signal,signal);
  assert.equal(calls[1][3].length,16); assert.equal(calls[1][4],signal);
  await nodes(view).find(n => text(n)==='Listeye ekle').props.onClick();
  assert.deepEqual(JSON.parse(JSON.stringify(calls[2])), [{name:'Takip', revision:7, symbols:[...list.symbols,{symbol:'DOAS',market_type:'BIST'}]}, 'personal']);
  assert.equal(list.symbols.length,1);
  assert.deepEqual(invalidated,['advanced-alarm-watchlists','rsi-tracker-watchlists']);
  list.symbols.push({symbol:'DOAS',market_type:'BIST'});
  assert.equal(nodes(render()).find(n=>text(n)==='Listede mevcut').props.disabled,true);
  const bars = nodes(summary.MiniCandles({candles}));
  assert.equal(bars.filter(n=>n.type==='rect').length,2);
  assert.deepEqual(bars.filter(n=>n.type==='line').map(n=>n.props.y1), [35.6,10]);
  assert.match(text(summary.MiniCandles({candles:[]})), /kaydı yok/);
});
