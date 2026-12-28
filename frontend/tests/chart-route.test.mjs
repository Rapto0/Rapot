import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { hooks, load, nodes, primitives, text } from './view-harness.mjs';

function loadSource(path, imports = {}) {
  const compiled = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = vm.createContext({
    exports: {}, URLSearchParams,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`);
      return imports[name];
    },
  });
  vm.runInContext(compiled, context);
  return context.exports;
}

const route = loadSource('../src/lib/chart-route.ts');
const comparison = loadSource('../src/lib/chart-comparison.ts');
const page = loadSource('../src/app/chart/page.tsx', {
  'react/jsx-runtime': jsxRuntime,
  '@/lib/chart-route': route,
  '@/components/charts/advanced-chart': {
    AdvancedChartPage: props => React.createElement('output', {
      'data-symbol': props.initialSymbol, 'data-market': props.initialMarket,
      'data-timeframe': props.initialTimeframe,
    }),
  },
}).default;

const selection = params => JSON.parse(JSON.stringify(route.resolveChartSelection(params)));

test('comparison layouts mount only visible charts and keep independent symbols and periods across layout changes', () => {
  const state = hooks();
  const { ChartComparisonGrid, comparisonHeight } = load('../src/components/charts/multi-chart-workspace.tsx', {
    react: state.react, 'next/dynamic': { default: () => 'comparison-chart' },
    '@/lib/chart-route': route, '@/lib/chart-comparison': comparison, '@/lib/utils': primitives['@/lib/utils'],
  });
  const primaryChild = jsxRuntime.jsx('primary-chart', {});
  const cursor = new comparison.ChartCursorSync();
  const render = (layout, market = 'Kripto', symbol = 'BTCUSDT') => {
    state.reset();
    const tree = nodes(ChartComparisonGrid({ layout, primary: { market, symbol }, cursor, heightClass: comparisonHeight(layout, false),
      catalogs: { bist: [], crypto: [] }, session: null, onPromote() {}, children: primaryChild }));
    assert.ok(tree.includes(primaryChild));
    return tree.filter(node => node.type === 'comparison-chart').map(node => node.props);
  };
  assert.equal(render('single').length, 0);
  assert.equal(render('horizontal').length, 1);
  assert.equal(render('vertical').length, 1);
  const grid = render('grid');
  assert.deepEqual(grid.map(panel => [panel.instrument.symbol, panel.timeframe, panel.linked]), [
    ['BTCUSDT', '15m', true], ['BTCUSDT', '1h', true], ['BTCUSDT', '4h', true],
  ]);
  grid[2].onInstrumentChange({ symbol: 'SOLUSDT', market: 'Kripto' });
  grid[2].onTimeframeChange('12h');
  assert.equal(render('single').length, 0);
  const reopened = render('grid', 'BIST', 'THYAO');
  assert.deepEqual(reopened.map(panel => [panel.instrument.symbol, panel.timeframe, panel.linked]), [
    ['THYAO', '15m', true], ['THYAO', '1h', true], ['SOLUSDT', '12h', false],
  ]);
  reopened[2].onInstrumentChange(null);
  assert.equal(render('grid', 'BIST', 'GARAN')[2].instrument.symbol, 'GARAN');
});

test('chart cursors map by time without highlighting a gap and clear only the owning pointer', () => {
  const hourly = [{ openAt: 0 }, { openAt: 3600 }, { openAt: 14_400 }];
  assert.equal(comparison.candleAtCursor(hourly, 5000, '1h'), hourly[1]);
  assert.equal(comparison.candleAtCursor(hourly, 11_000, '1h'), null);
  assert.equal(comparison.candleAtCursor(hourly, -1, '1h'), null);
  const feb = { openAt: Date.parse('2028-02-01T00:00:00Z') / 1000 };
  assert.equal(comparison.candleAtCursor([feb], Date.parse('2028-02-29T13:00:00Z') / 1000, '1mo'), feb);
  assert.equal(comparison.candleAtCursor([feb], Date.parse('2028-03-01T00:00:00Z') / 1000, '1mo'), null);

  const cursor = new comparison.ChartCursorSync();
  const times = [[], [], []];
  cursor.setEnabled(true);
  const release = times.map((values, index) => cursor.subscribe(index, time => values.push(time)));
  cursor.publish(1, 5000);
  cursor.publish(0, null);
  cursor.publish(1, 5000);
  assert.deepEqual(times, [[5000], [], [5000]]);
  release[1]();
  assert.deepEqual(times, [[5000, null], [], [5000, null]]);
  cursor.publish(0, 8000);
  cursor.setEnabled(false);
  cursor.publish(0, 9000);
  assert.deepEqual(times[2], [5000, null, 8000, null]);
});

test('chart awaits Next searchParams before selecting the requested crypto chart', async () => {
  let resolve;
  const searchParams = new Promise(done => { resolve = done; });
  let finished = false;
  const rendered = page({ searchParams }).then(element => {
    finished = true;
    return renderToStaticMarkup(element);
  });
  await Promise.resolve();
  assert.equal(finished, false);
  resolve({ symbol: ' btcusdt ', market: ' Kripto ' });
  assert.match(await rendered, /data-symbol="BTCUSDT" data-market="Kripto"/);
});

test('each route render forwards new symbol and market props without a stale selection', async () => {
  for (const [symbol, market] of [['ASELS', 'BIST'], ['ETHUSDT', 'Kripto'], ['THYAO', 'BIST']]) {
    const html = renderToStaticMarkup(await page({ searchParams: Promise.resolve({ symbol, market }) }));
    assert.ok(html.includes(`data-symbol="${symbol}" data-market="${market}"`));
  }
});

test('missing, repeated and mixed-case query values have deterministic defaults', () => {
  assert.deepEqual(selection(), { symbol: 'THYAO', market: 'BIST' });
  assert.deepEqual(selection({ market: 'KRIPTO' }), { symbol: 'BTCUSDT', market: 'Kripto' });
  assert.deepEqual(selection({ symbol: [' asels ', 'BTCUSDT'], market: ['bist', 'Kripto'] }), { symbol: 'ASELS', market: 'BIST' });
  assert.deepEqual(selection({ symbol: ['', 'ETHUSDT'], market: ['kripto', 'BIST'] }), { symbol: 'BTCUSDT', market: 'Kripto' });
  assert.deepEqual(selection({ symbol: [], market: [] }), { symbol: 'THYAO', market: 'BIST' });
  assert.deepEqual(selection({ symbol: 'asels', market: 'unknown' }), { symbol: 'ASELS', market: 'BIST' });
});

test('alarm links open supported chart periods without guessing unsupported history', async () => {
  assert.deepEqual(selection({ symbol: 'BTCUSDT', market: 'Kripto', timeframe: '240' }), { symbol: 'BTCUSDT', market: 'Kripto', timeframe: '4h' });
  assert.equal(selection({ timeframe: '3D' }).timeframe, '3d');
  assert.equal(selection({ timeframe: '1m' }).timeframe, undefined);
  assert.equal(selection({ timeframe: '5S', market: 'Kripto' }).timeframe, undefined);
  const html = renderToStaticMarkup(await page({ searchParams: Promise.resolve({ symbol: 'BTCUSDT', market: 'Kripto', timeframe: '4h' }) }));
  assert.match(html, /data-timeframe="4h"/);
});

test('invalid symbol syntax falls back within the selected market', () => {
  for (const symbol of [' ', 'BTC/USDT', '../x', 'BTC?market_type=BIST', '<script>', 'A'.repeat(33), 'SI\nSE', 'İSCTR']) {
    assert.deepEqual(selection({ symbol, market: 'Kripto' }), { symbol: 'BTCUSDT', market: 'Kripto' });
    assert.deepEqual(selection({ symbol, market: 'BIST' }), { symbol: 'THYAO', market: 'BIST' });
  }
  assert.equal(selection({ symbol: '1000satsusdt', market: 'Kripto' }).symbol, '1000SATSUSDT');
  // A syntactically valid unknown ticker remains visible; this is not a symbol registry.
  assert.equal(selection({ symbol: 'NOTLISTED', market: 'BIST' }).symbol, 'NOTLISTED');
});

test('chart without searchParams renders the default BIST chart', async () => {
  assert.match(renderToStaticMarkup(await page({})), /data-symbol="THYAO" data-market="BIST"/);
});

test('toolbar forwards symbol, period and indicator actions with market-specific periods', () => {
  const state = hooks();
  const calls = [];
  const icons = new Proxy({}, { get: () => 'test-icon' });
  const { ChartTopToolbar } = load('../src/components/charts/chart-top-toolbar.tsx', {
    '@/lib/chart-comparison': comparison,
    ...primitives, react: state.react, 'lucide-react': icons,
    '@/components/ui/icon-button': { IconButton: 'button' },
    '@/lib/market-feed': { finiteNumber: value => typeof value === 'number' && Number.isFinite(value) },
    '@/lib/indicators': { AVAILABLE_INDICATORS: [{ id: 'rsi', name: 'RSI', shortName: 'RSI' }] },
    './chart-constants': {
      BIST_ALLOWED_TIMEFRAMES: new Set(['1d']), CRYPTO_WATCHLIST: ['BTCUSDT'],
      QUICK_TIMEFRAMES: [{ label: '1G', value: '1d' }, { label: '1D', value: '1m' }],
      TIMEFRAME_CATEGORIES: [{ category: 'Gün', items: [{ label: 'Günlük', value: '1d' }] }],
    },
  });
  const props = {
    marketType: 'BIST', symbol: 'THYAO', timeframe: '1d', timeZoneLabel: 'Türkiye saati', dataSource: 'BIST',
    symbolSearch: { open: true, query: 'ase', bistSymbols: ['ASELS', 'THYAO'], onSelect: (...args) => calls.push(args) },
    quote: {}, activeIndicators: [], onTimeframeChange: value => calls.push(['period', value]),
    indicatorActions: { add: id => calls.push(['indicator', id]) },
  };
  const render = () => { state.reset(); return nodes(ChartTopToolbar(props)); };
  let tree = render();
  tree.find(node => node.type === 'button' && text(node) === 'ASELSBIST').props.onClick();
  tree.find(node => node.type === 'button' && text(node) === '1G').props.onClick();
  assert.ok(!tree.some(node => text(node) === '1D'));
  tree.find(node => node.props.label === 'İndikatör menüsünü aç').props.onClick();
  tree = render();
  tree.find(node => node.type === 'button' && text(node) === 'RSI').props.onClick();
  assert.deepEqual(calls, [['ASELS', 'BIST'], ['period', '1d'], ['indicator', 'rsi']]);
  assert.ok(render().some(node => node.props.label === 'İndikatör menüsünü aç'));
  props.marketType = 'Kripto';
  assert.ok(render().some(node => node.type === 'button' && text(node) === '1D'));
});

test('watchlist drawer keeps local actions and server navigation on their own source tabs', () => {
  const calls = [];
  const icons = new Proxy({}, { get: () => 'test-icon' });
  const { ChartWatchlistDrawer } = load('../src/components/charts/chart-watchlist-drawer.tsx', {
    ...primitives, 'lucide-react': icons, '@/components/ui/icon-button': { IconButton: 'button' },
    '@/lib/watchlist-alarms': { ALARM_INDICATOR_OPTIONS: [], ALARM_TIMEFRAME_OPTIONS: [] },
    './chart-constants': { WATCHLIST_UTILITY_ITEMS: [] },
    './server-watchlist-panel': { ServerWatchlistPanel: 'server-list' },
  });
  const props = {
    symbol: 'BTCUSDT', marketType: 'Kripto', sessionKey: 'admin:1', source: 'local',
    onSourceChange: value => calls.push(['source', value]), onSelect: (...args) => calls.push(['symbol', ...args]),
    local: { activeList: { id: 'local / 1', rows: [{ kind: 'symbol', marketType: 'Kripto', rawSymbol: 'ETHUSDT' }] },
      panel: 'alerts', rules: [], cryptoQuotes: new Map(), bistQuotes: new Map(), symbolCount: 1 },
    actions: { removeRow: index => calls.push(['remove', index]) },
    layout: {},
  };
  const root = nodes(ChartWatchlistDrawer(props));
  const body = root.find(node => node.type.name === 'LocalChartWatchlist');
  const local = nodes(body.type(body.props));
  local.find(node => node.type === 'button' && node.props.title?.startsWith('ETHUSDT')).props.onClick();
  local.find(node => node.props.label === 'ETHUSDT satırını kaldır').props.onClick();
  assert.ok(local.some(node => node.props.href === '/alarms?watchlist=local%20%2F%201'));
  assert.ok(!root.some(node => node.type === 'server-list'));
  root.find(node => node.type === 'button' && text(node) === 'Sunucu listeleri').props.onClick();
  const server = nodes(ChartWatchlistDrawer({ ...props, source: 'server' })).find(node => node.type === 'server-list');
  assert.equal(server.key, 'admin:1');
  server.props.onSelect('THYAO', 'BIST');
  assert.deepEqual(calls, [['symbol', 'ETHUSDT', 'Kripto'], ['remove', 0], ['source', 'server'], ['symbol', 'THYAO', 'BIST']]);
});

test('watchlist dialogs retain text and confirmation modes', () => {
  const { ChartWatchlistDialog } = load('../src/components/charts/chart-watchlist-dialog.tsx', {
    '@/components/ui/action-dialog': { ActionDialog: 'watchlist-dialog' },
  });
  const render = dialog => ChartWatchlistDialog({ dialog }).props;
  const rename = render({ type: 'renameWatchlist', watchlistId: 'local', value: 'Günlük' });
  assert.equal(rename.mode, 'prompt');
  assert.equal(rename.value, 'Günlük');
  const clear = render({ type: 'clearWatchlistNotes', watchlistId: 'local', watchlistName: 'Günlük' });
  assert.equal(clear.mode, 'confirm');
  assert.equal(clear.variant, 'danger');
  assert.match(clear.description, /Günlük/);
  assert.equal(render(null).open, false);
});

test('candle requests preserve AbortSignal and encode route/query values', async () => {
  let requested;
  const response = { candles: [] };
  const market = loadSource('../src/lib/api/market-api.ts', {
    './core': { API_BASE_URL: '/api', fetchApi: async (url, options) => { requested = { url, options }; return response; } },
  });
  const controller = new AbortController();
  assert.equal(await market.fetchCandles('A/B?C', 'Kripto&x=1', '1d&limit=999', 320, { signal: controller.signal }), response);
  const url = new URL(requested.url, 'https://example.invalid');
  assert.equal(url.pathname, '/api/candles/A%2FB%3FC');
  assert.equal(url.searchParams.get('market_type'), 'Kripto&x=1');
  assert.equal(url.searchParams.get('timeframe'), '1d&limit=999');
  assert.equal(url.searchParams.get('limit'), '320');
  assert.equal(url.searchParams.get('x'), null);
  assert.equal(requested.options.signal, controller.signal);
  controller.abort();
  assert.equal(requested.options.signal.aborted, true);
});

test('the shared candle route carries the market, period and limit', async () => {
  let requested;
  const market = loadSource('../src/lib/api/market-api.ts', {
    './core': { API_BASE_URL: '/api', fetchApi: async (url, options) => { requested = { url, options }; return { candles: [] }; } },
  });
  await market.fetchCandles('THYAO');
  assert.equal(requested.url, '/api/candles/THYAO?market_type=BIST&timeframe=1d&limit=500');
  assert.equal(requested.options.signal, undefined);
});

test('useChartCandles reads local daily BIST by default and forwards source=legacy only when selected', async () => {
  const calls = [];
  let queryConfig;
  let caps;
  const hook = loadSource('../src/lib/hooks/use-chart-candles.ts', {
    '@tanstack/react-query': { useQuery: config => {
      if (config.queryKey[0] === 'market-capabilities') return { data: caps };
      queryConfig = config;
      return config;
    } },
    '@/lib/api/market-api': { fetchCandles: async (...args) => { calls.push(args); return { candles: [] }; } },
    '@/lib/api/core': { API_BASE_URL: '/api' },
  });
  const defaultBist = hook.useChartCandles('THYAO', 'BIST', '1d', true, 'admin', 999);
  assert.equal(defaultBist.historySupported, true);
  assert.equal(defaultBist.source, 'default');
  assert.equal(queryConfig.enabled, true);
  assert.deepEqual(JSON.parse(JSON.stringify(queryConfig.queryKey)), ['chart-candles', 'THYAO', 'BIST', '1d', 'admin', 999, 1000]);

  const legacyBist = hook.useChartCandles('THYAO', 'BIST', '1d', true, 'admin', 999, true);
  assert.equal(legacyBist.historySupported, true);
  assert.equal(legacyBist.source, 'legacy');
  assert.equal(queryConfig.enabled, true);
  assert.deepEqual(JSON.parse(JSON.stringify(queryConfig.queryKey)), ['chart-candles', 'THYAO', 'BIST', '1d', 'admin', 999, 'legacy', 1000]);
  const signal = new AbortController().signal;
  await queryConfig.queryFn({ signal });
  assert.equal(calls[0][4].signal, signal);
  assert.equal(calls[0][4].source, 'legacy');
  caps = { BIST: { entitlement: 'eod', native_timeframes: ['1d'] } };
  assert.equal(hook.useChartCandles('THYAO', 'BIST', '1d', true, 'admin', 999).historySupported, true);
  await queryConfig.queryFn({ signal });
  assert.equal(calls[1][4].source, undefined);
});

const studies = loadSource('../src/lib/chart-studies.ts');
const sample = Array.from({length: 45}, (_, i) => {
  const close = i + 1;
  return {time: String(i), open: close, high: close+1, low: close-1, close, volume: close};
});

test('chart accepts tf links and remains compatible with timeframe, validating the active market', () => {
  assert.equal(route.resolveChartSelection({tf: '3D', timeframe: '1d'}).timeframe, '3d');
  assert.equal(route.resolveChartSelection({tf: '1m', timeframe: '2wk'}).timeframe, '2wk');
  assert.equal(route.resolveChartSelection({market: 'Kripto', tf: '120'}).timeframe, '2h');
});

test('Heikin Ashi uses the previous synthetic open/close without modifying raw candle history', () => {
  const input = [{open: 10, close: 20, high: 24, low: 10, time: 1}, {open: 25, close: 25, high: 26, low: 24, time: 2}];
  const result = studies.heikinAshi(input);
  assert.equal(result[0].close, 16);
  assert.equal(result[1].open, 15.5);
  assert.equal(result[1].low, 15.5);
  assert.equal(input[1].low, 24);
});

test('volume MA20 needs twenty consecutive measured bars and never fills missing volume', () => {
  const {histogram, mean} = studies.volumeStudy(sample.map((bar,i) => i === 21 ? {...bar, volume:null} : bar));
  assert.equal(histogram.length, 44);
  assert.equal(mean[18].value, undefined);
  assert.equal(mean[19].value, 10.5);
  assert.equal(mean[20].value, 11.5);
  assert.equal(mean[40].value, undefined);
  assert.equal(mean[41].value, 32.5);
  const empty = sample.map(bar => ({...bar, volume:null}));
  assert.equal(studies.volumeStudy(empty).histogram.length, 0);
  assert.ok(studies.priceStudy('vwap', empty, {period:3})[0].every(p => p.value === undefined));
});

test('moving averages, rolling VWAP, channels, trend and SAR use deterministic OHLCV points', () => {
  const study = id => studies.priceStudy(id, sample, {period: 3, multiplier: 2});
  assert.equal(study('sma')[0][0].value, 2);
  assert.equal(study('ema')[0][0].value, 2.25);
  assert.equal(study('wma')[0][1].value, 20/6);
  assert.equal(study('vwap')[0][1].value, 29/9);
  assert.equal(study('bb')[1][0].value, 2+2*Math.sqrt(14/3-4));
  assert.equal(study('keltner')[2][0].value, 2.25-4);
  assert.equal(study('supertrend')[0][0].value, 7);
  assert.equal(study('supertrend')[0].at(-1).value, 41);
  assert.equal(study('sar')[0][0].value, 0);
  assert.ok(study('sar')[0].at(-1).value < 45);
});

test('worker keeps distinct instances of a study and a lower panel, skipping hidden entries', () => {
  const worker = {};
  let response;
  worker.postMessage = message => { response = message; };
  const imports = {
    '@/lib/chart-studies': studies,
    '@/lib/indicators': loadSource('../src/lib/indicators.ts'),
  };
  const source = readFileSync(new URL('../src/workers/indicator-worker.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(compiled, {exports:{}, self: worker, performance, require: name => imports[name]});
  const desc = (id, instance, period, visible=true) => ({ id, instance, params:{period}, visible, isOverlay:id === 'ema' });
  worker.onmessage({data: {type:'compute-indicators',requestId:1,candles:sample,
    indicators:[desc('ema','ema',20),desc('ema','ema:2',40),desc('ema','ema:3',5,false),desc('rsi','rsi',14),desc('rsi','rsi:2',7)]}});
  assert.equal(response.studies.ema[0].length,26);
  assert.equal(response.studies['ema:2'][0].length,6);
  assert.equal(response.studies['ema:3'],undefined);
  assert.notEqual(response.panes.rsi.line.length,response.panes['rsi:2'].line.length);
});
