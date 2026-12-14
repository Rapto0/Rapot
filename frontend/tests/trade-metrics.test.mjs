import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from 'lucide-react';
import ts from 'typescript';

function loadSource(path, imports = {}) {
  const compiled = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const context = vm.createContext({
    URLSearchParams,
    exports: {},
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`);
      return imports[name];
    },
  });
  vm.runInContext(compiled, context);
  return context.exports;
}

const normalizers = loadSource('../src/lib/api/normalizers.ts');
const metrics = loadSource('../src/lib/metric-display.ts');
const valuation = loadSource('../src/lib/trade-valuation.ts');
const trade = {
  id: 1, symbol: 'THYAO', market_type: 'BIST', direction: 'BUY',
  price: 100, quantity: 1, pnl: 50, status: 'CLOSED', created_at: '2026-09-10T10:00:00Z',
};
const stats = {
  total_signals: 0, total_trades: 3, open_trades: 1, closed_trades: 1,
  total_pnl: 0, win_rate: 0, scan_count: 0,
};

const adminSession = { user: { username: 'admin', is_admin: true, disabled: false }, expiresAt: 9999 };

function tradeStats(rawStats, session = adminSession) {
  const queries = [];
  const hooks = loadSource('../src/lib/hooks/use-trades.ts', {
    '@tanstack/react-query': { useQuery: options => { queries.push(options); return { data: options.select(rawStats) }; } },
    '@/lib/api/client': { ...normalizers, fetchStats() {}, fetchTrades() {} },
    './use-session': { useSession: () => session },
  });
  return { data: hooks.useTradeStats().data, query: queries[0] };
}

const container = ({ children, className }) => React.createElement('div', { className }, children);
const utils = {
  cn: (...values) => values.filter(Boolean).join(' '),
  formatDate: value => value,
  getTimeAgo: value => value,
};
const sharedImports = {
  react: React,
  'react/jsx-runtime': jsxRuntime,
  'lucide-react': icons,
  '@/lib/utils': utils,
  '@/lib/metric-display': metrics,
  '@/components/ui/card': {
    Card: container, CardContent: container, CardHeader: container, CardTitle: container,
  },
  '@/components/ui/badge': { Badge: container },
};

const emptyFeed = { status: 'connected', prices: {}, receivedAtBySymbol: {}, sourceTimeBySymbol: {}, liveBySymbol: {} };
function liveFeed(prices, now = Date.now()) {
  const symbols = Object.keys(prices);
  return { status: 'connected', prices: Object.fromEntries(symbols.map(s => [s, { price: prices[s] }])),
    receivedAtBySymbol: Object.fromEntries(symbols.map(s => [s, now])),
    sourceTimeBySymbol: Object.fromEntries(symbols.map(s => [s, now])),
    liveBySymbol: Object.fromEntries(symbols.map(s => [s, true])), };
}

function renderTrades(rawTrades, rawStats = undefined, session = adminSession, { feed = emptyFeed, exposure, onWatch } = {}) {
  const page = loadSource('../src/app/trades/page.tsx', {
    ...sharedImports,
    'next/link': { __esModule: true, default: ({ children, ...props }) => React.createElement('a', props, children) },
    '@/components/ui/button': { Button: container },
    '@/components/ui/page-shell': { PageShell: ({ children, description }) => React.createElement('main', null, description, children) },
    '@/components/ui/kpi-ribbon': { KpiRibbon: ({ items }) => React.createElement('aside', null,
      items.map(item => React.createElement('span', { key: item.label, 'data-tone': item.tone }, `${item.label}: ${item.value}`))) },
    '@/components/ui/filter-chips': { FilterChips: () => null },
    '@/components/trades/trade-analytics': { TradeAnalytics: () => null },
    '@/components/ui/table': Object.fromEntries([
      ['Table', 'table'], ['TableBody', 'tbody'], ['TableCell', 'td'], ['TableHead', 'th'],
      ['TableHeader', 'thead'], ['TableRow', 'tr'],
    ]),
    '@/lib/hooks/use-session': { useSession: () => session },
    '@/lib/hooks/use-binance-ticker': { useBinanceTickerFeed: (symbols, options) => { onWatch?.(symbols, options); return feed; } },
    '@/lib/trade-valuation': valuation,
    '@/lib/api/core': { ApiError: class ApiError extends Error {} },
    '@/lib/hooks/use-trades': {
      TRADE_HISTORY_LIMIT: 100,
      useTrades: () => ({ data: rawTrades.map(normalizers.transformTrade), isLoading: false, isError: false }),
      useOpenTradeExposure: () => ({ data: exposure, isError: false }),
      useTradeAnalytics: () => ({ data: undefined, isError: false }),
      useTradeStats: () => ({ data: rawStats === undefined ? undefined : tradeStats(rawStats, session).data }),
    },
    '@/components/shared/error-boundary': { EmptyState: () => null },
  });
  return renderToStaticMarkup(React.createElement(page.default));
}

function cells(html) {
  return [...html.matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(match => match[1].replace(/<[^>]*>/g, ''));
}

test('realized PnL percentage uses entry price times quantity, including loss and measured zero', () => {
  for (const [quantity, pnl, expected] of [[1, 50, 50], [5, 50, 10], [5, -25, -5], [5, 0, 0]]) {
    const result = normalizers.transformTrade({ ...trade, quantity, pnl });
    assert.equal(result.pnl, pnl);
    assert.equal(result.pnlPercent, expected);
    assert.equal(result.currentPrice, null);
  }
});

test('missing, non-numeric and non-finite PnL is unknown rather than zero', () => {
  for (const pnl of [null, undefined, NaN, Infinity, -Infinity, '50']) {
    const result = normalizers.transformTrade({ ...trade, pnl });
    assert.equal(result.pnl, null);
    assert.equal(result.pnlPercent, null);
  }
});

test('invalid or overflowing notional never yields a fabricated percentage', () => {
  for (const invalid of [
    { quantity: 0 }, { quantity: -1 }, { quantity: null }, { quantity: NaN }, { quantity: Infinity },
    { price: 0 }, { price: -1 }, { price: null }, { price: NaN }, { price: Infinity },
    { price: Number.MAX_VALUE, quantity: 2 }, { price: Number.MIN_VALUE, quantity: 0.5 },
    { price: Number.MIN_VALUE, pnl: Number.MAX_VALUE },
  ]) {
    const result = normalizers.transformTrade({ ...trade, ...invalid });
    assert.equal(result.pnlPercent, null, JSON.stringify(invalid));
    assert.equal(result.pnl, invalid.pnl ?? trade.pnl, 'A measured realized amount remains distinct from unknown percentage');
  }
});

test('OPEN, CANCELLED and unknown status cannot claim a measured PnL or current quote', () => {
  for (const status of ['OPEN', 'CANCELLED', 'BROKEN', null, undefined]) {
    const result = normalizers.transformTrade({ ...trade, status, pnl: 123, current_price: 150 });
    assert.equal(result.pnl, null);
    assert.equal(result.pnlPercent, null);
    assert.equal(result.currentPrice, null);
    assert.equal(result.status, ['OPEN', 'CANCELLED'].includes(status) ? status : null);
  }
});

test('missing dates and unknown trade direction never become now or BUY', () => {
  for (const created_at of [null, undefined, '', 'invalid']) {
    const result = normalizers.transformTrade({ ...trade, created_at, direction: 'invalid' });
    assert.equal(result.createdAt, null);
    assert.equal(result.direction, null);
  }
});

test('stats use the explicit CLOSED count and preserve legacy unknown counts and absent metrics', () => {
  const { data: result, query } = tradeStats(stats);
  assert.equal(query.enabled, true);
  assert.equal(query.retry, false);
  assert.equal(query.queryKey[2], 'admin:9999');
  assert.equal(result.closed, 1, 'The third CANCELLED trade is not CLOSED');
  assert.equal(result.openPnL, null);
  assert.equal(result.totalPnL, 0);
  assert.equal(result.closedPnL, 0);
  const legacy = normalizers.transformStats({ ...stats, closed_trades: undefined });
  assert.equal(legacy.closedPositions, null);
  assert.equal(legacy.totalPnLPercent, null);
  for (const key of ['totalSignals', 'lastScanTime', 'todaySignals']) assert.ok(!Object.hasOwn(legacy, key));
});

test('invalid aggregate fields and dates stay unknown while source zero counts remain zero', () => {
  const result = normalizers.transformStats({
    ...stats, total_pnl: Infinity, win_rate: NaN, total_trades: -1, open_trades: 1.5,
    closed_trades: null, total_signals: 0,
  });
  for (const key of ['totalPnL', 'winRate', 'totalTrades', 'openPositions', 'closedPositions']) {
    assert.equal(result[key], null);
  }
  assert.ok(!Object.hasOwn(result, 'totalSignals'));
  assert.equal(normalizers.transformStats({ ...stats, total_trades: 0 }).totalTrades, 0);
});

test('metric renderers give unknown values a neutral dash and measured zero remains visible', () => {
  for (const value of [undefined, null, NaN, Infinity, -Infinity]) {
    assert.equal(metrics.formatMetric(value), '—');
    assert.equal(metrics.formatMetricPercent(value), '—');
    assert.equal(metrics.formatTradePrice(value, 'BIST'), '—');
    assert.equal(metrics.metricTone(value), 'neutral');
    assert.equal(metrics.metricTextClass(value), 'text-muted-foreground');
  }
  assert.equal(metrics.formatMetric(0), '0,00');
  assert.equal(metrics.formatMetricPercent(0), '0,00%');
});

test('actual trades page renders quantity-adjusted PnL, loss and measured zero', () => {
  for (const [quantity, pnl, percentage] of [[1, 50, '+50,00%'], [5, 50, '+10,00%'], [5, -25, '-5,00%'], [5, 0, '+0,00%']]) {
    const result = cells(renderTrades([{ ...trade, quantity, pnl }], stats));
    assert.equal(result[4], '—', 'Current price is not copied from entry');
    assert.ok(result[6].endsWith(percentage), result[6]);
    assert.equal(result[8], 'Kapalı');
  }
});

test('actual trades page renders unknown current/PnL/date and separates cancelled or unknown status', () => {
  for (const [status, label] of [['OPEN', 'Açık'], ['CANCELLED', 'İptal'], ['invalid', 'Bilinmiyor']]) {
    const html = renderTrades([{ ...trade, status, created_at: null }]);
    const result = cells(html);
    assert.equal(result[4], '—');
    assert.equal(result[6], '——');
    assert.equal(result[7], '—');
    assert.equal(result[8], label);
    assert.equal(result[9], '—');
    assert.ok(html.includes('Gerçekleşmiş PnL'));
    assert.ok(html.includes('Kapalı: —'));
    assert.ok(html.includes('işlem para biriminde'));
  }
  const zeroQuantity = cells(renderTrades([{ ...trade, quantity: 0 }]));
  assert.ok(zeroQuantity[6].endsWith('—'));
});

test('trades page and hooks enforce admin session boundaries and use Turkish KPI labels', () => {
  for (const guest of [null, { user: { username: 'reader', is_admin: false, disabled: false }, expiresAt: 10 }, { user: { username: 'admin', is_admin: true, disabled: true }, expiresAt: 10 }]) {
    const queries = [];
    const hooks = loadSource('../src/lib/hooks/use-trades.ts', {
      '@tanstack/react-query': { useQuery: options => { queries.push(options); return { data: undefined }; } },
      '@/lib/api/client': { ...normalizers, fetchStats() {}, fetchTrades() {} },
      './use-session': { useSession: () => guest },
    });
    hooks.useTrades();
    hooks.useTradeStats();
    hooks.useOpenTradeExposure();
    hooks.useTradeAnalytics();
    assert.ok(queries.every(query => query.enabled === false));
    const html = renderTrades([trade], stats, guest);
    assert.ok(html.includes('/login?next=%2Ftrades'));
    assert.ok(!html.includes('THYAO'));
  }
  const adminHtml = renderTrades([trade], stats, adminSession);
  assert.ok(adminHtml.includes('Kazanma Oranı'));
  assert.ok(!adminHtml.includes('Win Rate'));
});

test('fresh quotes price each side, with zero and missing notional kept distinct', () => {
  const open = { ...trade, symbol: 'btcusdt', market_type: 'Kripto', status: 'OPEN', quantity: 2 };
  for (const [direction, price, amount, percent] of [['BUY', 120, 40, 20], ['SELL', 120, -40, -20], ['SELL', 100, 0, 0]]) {
    const record = normalizers.transformTrade({ ...open, direction });
    const result = valuation.valueOpenTrade(record, { price, live: true });
    assert.equal(record.pricingSymbol, 'BTCUSDT');
    assert.equal(result.amount, amount);
    assert.equal(result.percent, percent);
  }
  const record = normalizers.transformTrade({ ...open, quantity: 0 });
  assert.equal(valuation.valueOpenTrade(record, { price: 120, live: true }), null);
  assert.equal(valuation.readTradeQuote(liveFeed({ BTCUSDT: 120 }, 1_000_000), 'BTCUSDT', 1_060_000).live, false);
  assert.equal(valuation.readTradeQuote({ ...liveFeed({ BTCUSDT: 120 }), status: 'reconnecting' }, 'BTCUSDT', Date.now()).live, false);
  assert.equal(normalizers.transformTrade({ ...open, symbol: 'ETHBTC' }).currency, null);
  assert.equal(normalizers.transformTrade({ ...open, market_type: 'unknown' }).currency, null);
});

test('history renders live row values and currency subtotals using positions outside the table', () => {
  const record = { ...trade, symbol: 'BTCUSDT', market_type: 'Kripto', status: 'OPEN', quantity: 2 };
  const rawStats = { ...stats, realized_pnl_by_currency: { TRY: 25, USDT: -7 } };
  const exposure = [
    { symbol: 'BTCUSDT', currency: 'USDT', positions: 2, priceable: 2, net_quantity: 3, net_cost: 300 },
    { symbol: 'ETHTRY', currency: 'TRY', positions: 1, priceable: 1, net_quantity: -2, net_cost: -250 },
    { symbol: null, currency: 'TRY', positions: 1, priceable: 0, net_quantity: null, net_cost: null },
  ];
  const feed = liveFeed({ BTCUSDT: 120, ETHTRY: 100 });
  const html = renderTrades([record], rawStats, adminSession, { exposure, feed, onWatch: symbols => {
    assert.deepEqual([...symbols], ['BTCUSDT', 'ETHTRY']);
  } });
  assert.match(cells(html)[4], /120,0000 USDTBinance/);
  assert.equal(cells(html)[7], '+40,00 USDT+20,00%');
  for (const text of ['+25,00 TRY', '-7,00 USDT', '+60,00 USDT', '+50,00 TRY', '1 / 2 açık pozisyon değerlendirildi']) {
    assert.ok(html.includes(text), text);
  }
  const staleHtml = renderTrades([record], rawStats, adminSession, { exposure, feed: { ...feed, status: 'offline' } });
  assert.match(cells(staleHtml)[4], /Son kayıt/);
  assert.equal(cells(staleHtml)[7], '—');
  assert.ok(!staleHtml.includes('+60,00 USDT'));
  assert.ok(!staleHtml.includes('+50,00 TRY'));
});

test('analytics renders separate curves, drawdowns and missing-date coverage', () => {
  const { TradeAnalytics } = loadSource('../src/components/trades/trade-analytics.tsx', {
    ...sharedImports,
    'next/dynamic': { __esModule: true, default: () => ({ currency }) => React.createElement('div', { 'data-curve': currency }) },
    '@/components/ui/button': { Button: container },
  });
  const report = (symbol, pnl, drawdown, closed, measured, dated) => ({
    closed_trades: closed, measured_trades: measured, dated_trades: dated,
    chart_pnl: pnl, max_drawdown: drawdown, drawdown_at: null,
    curve: [{ time: 1760000000000, pnl }], symbols: [{ symbol, pnl, trades: measured }],
  });
  const data = { currencies: { TRY: report('THYAO', 65, 10, 2, 2, 2), USDT: report('BTCUSDT', -4, 15, 5, 4, 3) }, unclassified_trades: 1 };
  const html = renderToStaticMarkup(React.createElement(TradeAnalytics, { data, isError: false }));
  for (const value of ['data-curve="TRY"', '+65,00 TRY', '10,00 TRY', 'THYAO',
    'data-curve="USDT"', '-4,00 USDT', '15,00 USDT', 'BTCUSDT',
    '3 / 5 kapanışı', '1 kaydın PnL’si eksik', 'Kapanış zamanı eksik 1 kayıt', '1 kapanışın para birimi']) {
    assert.ok(html.includes(value), value);
  }
});
