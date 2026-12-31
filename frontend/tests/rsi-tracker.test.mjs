import assert from 'node:assert/strict';
import test from 'node:test';
import { load, hooks, nodes, text, primitives } from './view-harness.mjs';

const model = load('../src/lib/rsi-tracker.ts');
const symbols = Array.from({ length: 53 }, (_, index) => `PAY${String(index).padStart(2, '0')}`);

function tracker({ allowed = true, responses = {}, bistQuote = {}, rsiRows = {}, rsiQuery = {}, lists = [], serverPage } = {}) {
  const state = hooks();
  const queries = [], requests = [], snapshots = [], streams = [], intervals = [];
  let mounted = false;
  const source = load('../src/components/scanner/rsi-tracker.tsx', { ...primitives,
    react: { ...state.react, useEffect(effect, deps) {
      if (!mounted && deps.length === 0) effect();
    } },
    '@tanstack/react-query': { useQuery: options => {
      queries.push(options);
      if (options.queryKey[0] === 'rsi-tracker-values') return { data: { rows: rsiRows, selection: serverPage?.(options.queryKey.at(-1)) }, dataUpdatedAt: 0,
        isFetchedAfterMount: true, refetch: () => requests.push('refresh-rsi'), ...rsiQuery };
      if (options.queryKey[0] === 'rsi-tracker-watchlists') return { data: { watchlists: lists }, refetch: () => requests.push('refresh-watchlists') };
      return { data: { symbols: options.queryKey[2] === 'BIST' ? symbols : ['BTCUSDT', 'ETHUSDT'] },
        refetch: () => requests.push('refresh-symbols'), ...responses[options.queryKey[2]] };
    } },
    '@/lib/api/ops-api': {
      fetchBistSymbols: signal => { requests.push(['BIST', signal]); },
      fetchCryptoSymbols: signal => { requests.push(['Kripto', signal]); },
      fetchRsiSnapshot: (...args) => { requests.push(['RSI', ...args]); },
    },
    '@/lib/api/advanced-alarms-api': { fetchServerWatchlists: signal => requests.push(['watchlists', signal]) },
    '@/lib/hooks/use-private-market': { usePrivateMarket: () => ({ allowed, sessionKey: 'admin:100' }) },
    '@/lib/hooks/use-market-snapshot': { useMarketSnapshot: (values, interval) => {
      snapshots.push(Array.from(values));
      intervals.push(interval);
      return { data: bistQuote, dataUpdatedAt: 0, refetch: () => requests.push('refresh-quotes') };
    } },
    '@/lib/hooks/use-binance-ticker': { useBinanceTickerFeed: (values, options) => {
      streams.push({ values: Array.from(values), ...options });
      return { prices: {}, receivedAtBySymbol: {}, status: 'connecting', flush: () => requests.push('refresh-crypto') };
    } },
    './symbol-summary': { SymbolSummary: 'dialog', FlashPrice: 'span' },
    '@/lib/terminal-preferences': { readTerminalPreferences: () => ({ market: 'BIST' }) },
    '@/lib/rsi-tracker': model,
  }, `\nconst window = { crypto: { randomUUID: () => '12345678-test-1234-1234-123456789abc' } };
    const Blob = class { constructor(parts) { this.csv = parts.join(''); } };
    const URL = { createObjectURL: blob => blob.csv, revokeObjectURL() {} };
    const document = { createElement: () => ({click() { exports.download = this.href; }}) };`);
  state.reset(); source.RsiTracker(); mounted = true;
  return { queries, requests, snapshots, streams, intervals, csv: () => source.download, render() { state.reset(); return source.RsiTracker(); } };
}

const button = (tree, label) => nodes(tree).find(node => node.type === 'button' && text(node) === label);
const symbolRows = tree => nodes(tree).filter(node => node.type === 'th' && node.props.scope === 'row');

test('tracker contains all sixteen unambiguous periods including two calendar months', () => {
  assert.deepEqual(Array.from(model.RSI_TIMEFRAMES, item => item.id),
    ['15m', '30m', '1h', '2h', '4h', '1D', '2D', '3D', '4D', '5D', '6D', '1W', '2W', '3W', '1M', '2M']);
  assert.equal(model.RSI_TIMEFRAMES.at(-1).label, '2 ay');
  assert.equal(new Set(model.RSI_TIMEFRAMES.map(item => item.short)).size, 16);
});

test('symbol normalization, search, ordering and pagination exclude malformed or duplicate entries', () => {
  const page = model.trackerPage([...symbols, ' pay00 ', '', '<script>', 'PAY00'], '', false, 900);
  assert.equal(page.total, 53); assert.equal(page.page, 2); assert.equal(page.pages, 3);
  assert.deepEqual(Array.from(page.rows), ['PAY50', 'PAY51', 'PAY52']);
  const search = model.trackerPage(['SISE', 'THYAO', 'ISCTR'], 'si', false, 1);
  assert.deepEqual(Array.from(search.rows), ['SISE']); assert.equal(search.page, 0);
  assert.deepEqual(Array.from(model.trackerPage(['A', 'B'], '', true, NaN).rows), ['B', 'A']);
  for (const payload of [null, undefined, {}, 'THYAO', 123]) assert.equal(model.trackerPage(payload, '', false, 0).total, 0);
  assert.deepEqual(Array.from(model.trackerPage(['THYAO', null, {}, 42], '', false, 0).rows), ['THYAO']);
});

test('column selection preserves at least one period and canonical order', () => {
  assert.deepEqual(Array.from(model.toggleRsiColumn(['1M'], '1M')), ['1M']);
  assert.deepEqual(Array.from(model.toggleRsiColumn(['1M'], '15m')), ['15m', '1M']);
  assert.deepEqual(Array.from(model.toggleRsiColumn(['15m', '1M'], '15m')), ['1M']);
});

test('chart links carry explicit market and price formatting never invents zero for missing data', () => {
  assert.equal(model.trackerChartHref('THYAO', 'BIST'), '/chart?symbol=THYAO&market=BIST');
  assert.equal(model.trackerChartHref('BTCUSDT', 'Kripto'), '/chart?symbol=BTCUSDT&market=Kripto');
  for (const value of [null, undefined, NaN, Infinity]) assert.equal(model.trackerNumber(value), '—');
  assert.equal(model.trackerNumber(0), '0');
});

test('first usable table requires price and numeric RSI on the same displayed row', () => {
  const snapshot = { observed_at: 100, rows: {
    A: { source_time: 99, cells: { '1D': { status: 'waiting', value: null } } },
    B: { source_time: 99, cells: { '1D': { status: 'ready', value: 55 } } },
  } };
  const quote = symbol => symbol === 'A' ? 10 : null;
  const milestones = (symbols, fresh) => ({ ...model.trackerOpeningMilestones(symbols, snapshot, ['1D'], fresh, 100, quote) });
  assert.deepEqual(milestones(['A', 'B'], true), { price: true, numeric: true, live: true, usable: false });
  assert.deepEqual(milestones(['A'], true), { price: true, numeric: false, live: false, usable: false });
  snapshot.rows.B.last_price = { value: 12 };
  assert.deepEqual(milestones(['B'], false), { price: true, numeric: true, live: false, usable: true });
});

test('a cached RSI stays visible as last received until the active page gets a fresh response', () => {
  const app = tracker({ rsiQuery: { isFetchedAfterMount: false, dataUpdatedAt: Date.now(),
    data: { observed_at: 100, rows: { PAY00: { source_time: 99, cells: { '1D': { status: 'ready', value: 55 } } } } } } });
  const cells = nodes(app.render()).filter(node => node.type === 'td');
  assert.ok(cells.some(node => node.props.title?.startsWith('Son alınan RSI') && text(node).includes('55')));
  assert.ok(cells.every(node => !node.props.title?.startsWith('Güncel fiyatla hesaplandı')));
  const query = app.queries.findLast(item => item.queryKey[0] === 'rsi-tracker-values');
  assert.equal(query.gcTime, model.TRACKER_REFRESH_MS);
  assert.equal(query.staleTime, 0);
});

test('active market supplies the universe and starts with a 25-symbol page', async () => {
  const app = tracker(); const tree = app.render(); const query = app.queries.findLast(query => query.queryKey[0] === 'rsi-tracker-symbols');
  assert.deepEqual(Array.from(query.queryKey), ['rsi-tracker-symbols', 'admin:100', 'BIST']);
  assert.equal(query.enabled, true); assert.equal(query.staleTime, 300_000); assert.equal(query.retry, false);
  assert.equal(query.placeholderData, undefined);
  assert.equal(symbolRows(tree).length, 25);
  assert.equal(app.snapshots.at(-1).length, 25);
  assert.ok(app.snapshots.at(-1).every(symbol => symbol.endsWith('.IS')));
  assert.deepEqual(app.streams.at(-1).values, []); assert.equal(app.streams.at(-1).paused, true);
  assert.deepEqual(app.requests, []);
  const signal = new AbortController().signal; await query.queryFn({ signal });
  assert.deepEqual(app.requests, [['BIST', signal]]);
  assert.equal(app.queries.at(-1).enabled, true);
  await app.queries.at(-1).queryFn({ signal });
  assert.equal(app.requests.at(-1)[3].length, symbols.length);
  assert.equal(app.requests.at(-1)[6].size, 25);
  assert.equal(nodes(tree).filter(node => node.type === 'td' && node.props.title === 'Veri hazırlanıyor').length, 25 * 16);
});

test('global crypto requests include Han pairs but exclude malformed symbols and duplicates', async () => {
  const app = tracker({ responses: { Kripto: { data: { symbols: ['BTCUSDT', 'ETHUSDT', 'BTCUSDT', 'X/USDT', 'XXEUR', '币安人生USDT', '牛来USDT'] } } } });
  let tree = app.render();
  button(tree, 'Kripto').props.onClick(); tree = app.render();
  await app.queries.at(-1).queryFn({ signal: undefined });
  assert.deepEqual(Array.from(app.requests.at(-1)[3]), ['BTCUSDT', 'ETHUSDT', '\u5e01\u5b89\u4eba\u751fUSDT', '\u725b\u6765USDT']);
  assert.equal(symbolRows(tree).length, 4);
});

test('switching markets resets page and search, retires BIST reads and never displays old market rows', async () => {
  const app = tracker(); let tree = app.render();
  button(tree, 'Sonraki').props.onClick(); tree = app.render();
  assert.match(text(symbolRows(tree)[0]), /PAY25/);
  nodes(tree).find(node => node.type === 'input' && node.props.type === 'search').props.onChange({ target: { value: 'PAY' } });
  button(tree, 'Kripto').props.onClick(); tree = app.render();
  assert.equal(nodes(tree).find(node => node.type === 'input' && node.props.type === 'search').props.value, '');
  assert.match(text(tree), /BTCUSDT/); assert.doesNotMatch(text(tree), /PAY25/);
  assert.deepEqual(app.snapshots.at(-1), []);
  assert.deepEqual(app.streams.at(-1).values, ['BTCUSDT', 'ETHUSDT']);
  assert.equal(app.streams.at(-1).paused, false);
  const query = app.queries.findLast(query => query.queryKey[0] === 'rsi-tracker-symbols'), signal = new AbortController().signal;
  assert.deepEqual(Array.from(query.queryKey), ['rsi-tracker-symbols', 'admin:100', 'Kripto']);
  await query.queryFn({ signal }); assert.deepEqual(app.requests, [['Kripto', signal]]);
});

test('page replacement and page size preserve the lease identity', async () => {
  const app = tracker({ rsiRows: { PAY00: { source_time: 1794651000, price: 42, cells: {
    '15m': { status: 'ready', value: 0, bar_time: 1794650400 },
    '1D': { status: 'candle', value: 71.123, bar_time: 1794614400 },
  } } } });
  let tree = app.render();
  assert.match(text(tree), /0Güncel fiyatla hesaplandı/);
  assert.match(text(tree), /71,12Son mum kaydı/);
  const signal = new AbortController().signal;
  await app.queries.at(-1).queryFn({ signal });
  const first = app.requests.at(-1);
  assert.equal(first[3].length, symbols.length); assert.equal(first[4].length, 16);
  assert.equal(first[6].page, 0);
  button(tree, 'Sonraki').props.onClick(); tree = app.render();
  await app.queries.at(-1).queryFn({ signal });
  const next = app.requests.at(-1);
  assert.equal(next[1], first[1]);
  assert.deepEqual(Array.from(next[3]), symbols);
  assert.equal(next[6].page, 1);
  assert.doesNotMatch(text(tree), /71,12/);
  const pageSize = nodes(tree).find(node => node.props['aria-label'] === 'Sayfa başına sembol');
  assert.deepEqual(nodes(pageSize).filter(node => node.type === 'option').map(node => node.props.value), [10, 25, 50, 100]);
  pageSize.props.onChange({ target: { value: '50' } }); tree = app.render();
  assert.equal(symbolRows(tree).length, 50);
  await app.queries.at(-1).queryFn({ signal });
  assert.equal(app.requests.at(-1)[6].page, 0);
  assert.equal(app.requests.at(-1)[6].size, 50);
  button(tree, 'Kripto').props.onClick(); tree = app.render();
  await app.queries.at(-1).queryFn({ signal });
  assert.deepEqual(Array.from(app.requests.at(-1)[3]), ['BTCUSDT', 'ETHUSDT']);
  assert.equal(app.requests.at(-1)[2], 'Kripto');
  assert.equal(app.requests.at(-1)[1], first[1]);
});

test('scanner bounds preparation checks and the refresh button immediately requests active data', async () => {
  const app = tracker();
  let tree = app.render();
  const values = app.queries.findLast(options => options.queryKey[0] === 'rsi-tracker-values');
  const lists = app.queries.findLast(options => options.queryKey[0] === 'rsi-tracker-watchlists');
  const data = { rows: { PAY00: { cells: { '1D': { status: 'waiting' } } } } };
  assert.equal(lists.refetchInterval, 120_000);
  assert.equal(values.refetchIntervalInBackground, false);
  await values.queryFn({ signal: new AbortController().signal });
  app.requests.length = 0;
  const firstCheck = values.refetchInterval({ state: { status: 'success', data } });
  assert.ok(firstCheck >= 1_000 && firstCheck <= 5_000);
  assert.equal(values.refetchInterval({ state: { status: 'error', data } }), 120_000);
  assert.equal(model.trackerPollInterval(data, 1_000, 1_600), 4_400);
  assert.equal(model.trackerPollInterval(data, 1_000, 6_000), 10_000);
  assert.equal(model.trackerPollInterval({ rows: { A: { cells: {
    '15m': { status: 'waiting', value: null }, '1D': { status: 'candle', value: 55 },
  } } } }, 1_000, 1_600), 10_000);
  assert.equal(model.trackerPollInterval(data, 1_000, 51_000), 10_000);
  assert.equal(model.trackerPollInterval(data, 1_000, 51_001), 20_000);
  assert.equal(model.trackerPollInterval(data, 1_000, 221_000), 20_000);
  assert.equal(model.trackerPollInterval(data, 1_000, 221_001), 120_000);
  assert.equal(model.trackerPollInterval({ rows: {} }, 1_000, 1_000), 120_000);
  const full = { rows: { A: { cells: { '1D': { status: 'capacity' } } } } };
  assert.equal(model.trackerPollInterval(full, 1_000, 1_100), 20_000);
  assert.equal(model.trackerPollInterval(full, 1_000, 221_001), 120_000);
  assert.equal(app.intervals.at(-1), 120_000);
  assert.equal(app.streams.at(-1).flushIntervalMs, 1000);
  button(tree, 'Yenile').props.onClick();
  assert.deepEqual(app.requests.splice(0), ['refresh-symbols', 'refresh-watchlists', 'refresh-rsi']);
  button(tree, 'Gecikmeli günlük fiyat').props.onClick(); tree = app.render();
  button(tree, 'Yenile').props.onClick();
  assert.deepEqual(app.requests.splice(0), ['refresh-symbols', 'refresh-watchlists', 'refresh-rsi', 'refresh-quotes']);
  button(tree, 'Kripto').props.onClick(); tree = app.render();
  button(tree, 'Yenile').props.onClick();
  assert.deepEqual(app.requests, ['refresh-symbols', 'refresh-watchlists', 'refresh-rsi', 'refresh-crypto']);
});

test('sign-out suppresses cached symbols, provider subscriptions and queries', () => {
  const app = tracker({ allowed: false }); const tree = app.render();
  assert.equal(app.queries.at(-1).enabled, false);
  assert.deepEqual(app.snapshots.at(-1), []); assert.deepEqual(app.streams.at(-1).values, []);
  assert.equal(app.streams.at(-1).paused, true);
  assert.doesNotMatch(text(tree), /PAY00/); assert.match(text(tree), /yönetici girişi/);
});

test('column picker removes columns, keeps the last one, and restores all periods', () => {
  const app = tracker(); let tree = app.render();
  nodes(tree).find(node => node.props['aria-controls'] === 'rsi-column-picker').props.onClick(); tree = app.render();
  for (let index = 0; index < 15; index++) { nodes(tree).filter(node => node.type === 'input' && node.props.type === 'checkbox')[index].props.onChange(); tree = app.render(); }
  tree = app.render();
  const choices = nodes(tree).filter(node => node.type === 'input' && node.props.type === 'checkbox');
  assert.equal(choices.filter(node => node.props.checked).length, 1);
  assert.equal(choices.at(-1).props.disabled, true);
  assert.equal(nodes(tree).filter(node => node.type === 'th' && node.props['aria-label']?.startsWith('RSI ')).length, 1);
  button(tree, 'Tüm sütunlar').props.onClick(); tree = app.render();
  assert.equal(nodes(tree).filter(node => node.type === 'th' && node.props['aria-label']?.startsWith('RSI ')).length, 16);
});

test('empty search, unavailable source and stale list errors remain distinct', () => {
  const empty = tracker(); let tree = empty.render();
  nodes(tree).find(node => node.type === 'input' && node.props.type === 'search').props.onChange({ target: { value: 'ZZZZ' } });
  tree = empty.render(); assert.match(text(tree), /Aramanızla eşleşen sembol yok/);
  assert.deepEqual(empty.snapshots.at(-1), []);
  const unavailable = tracker({ responses: { BIST: { data: undefined, isError: true } } }).render();
  assert.match(text(unavailable), /Sembol listesine erişilemiyor/); assert.doesNotMatch(text(unavailable), /eşleşen sembol yok/);
  const stale = tracker({ responses: { BIST: { isError: true } } }).render();
  assert.match(text(stale), /Son alınan liste gösteriliyor; güncel olmayabilir/);
  assert.equal(symbolRows(stale).length, 25);
});


test('saved column preferences allowlist known periods and reject empty or malformed storage', () => {
  for (const raw of [null, 'bad', '[]', '{}', '["secret"]', 'null']) {
    assert.deepEqual(Array.from(model.storedRsiColumns(raw)), Array.from(model.ALL_RSI_COLUMNS));
  }
  assert.deepEqual(Array.from(model.storedRsiColumns('["2M","1D","secret","1D"]')), ['1D', '2M']);
});

test('RSI filtering combines periods and excludes missing, candle, stale and invalid values', () => {
  const snapshot = { rows: {} };
  const cell = (value, status = 'ready') => ({ value, status, bar_time: 99 });
  for (const symbol of ['A', 'B', 'C', 'D', 'E']) snapshot.rows[symbol] = { source_time: 100, cells: { '1D': cell(20), '2W': cell(70) } };
  snapshot.rows.B.cells['2W'].value = 90;
  snapshot.rows.C.cells['1D'].status = 'candle';
  snapshot.rows.D.source_time = 20;
  snapshot.rows.E.cells['1D'].value = NaN;
  const filters = [{ period: '1D', min: '0', max: '30' }, { period: '2W', min: '50', max: '80' }];
  assert.deepEqual(Array.from(model.trackerResultRows(['A', 'B', 'C', 'D', 'E', 'MISSING'], snapshot, filters, null, true, 101)), ['A']);
  assert.equal(model.trackerResultRows(['A'], snapshot, filters, null, false, 101).length, 0);
  assert.equal(model.trackerResultRows(['A'], snapshot, [{ period: '1D', min: '90', max: '20' }], null, true, 101).length, 0);
  assert.equal(model.trackerResultRows(['A'], snapshot, [{ period: '1D', min: 'bad', max: '' }], null, true, 101).length, 0);
  assert.deepEqual(Array.from(model.trackerResultRows(['A', 'C', 'MISSING'], snapshot, [], null, false, 101)), ['A', 'C', 'MISSING']);
});

test('RSI sorting keeps missing or stale observations last in both directions', () => {
  const snapshot = { rows: { A: { source_time: 100, cells: { '1D': { value: 0, status: 'ready' } } },
    B: { source_time: 100, cells: { '1D': { value: 80, status: 'ready' } } },
    C: { source_time: 10, cells: { '1D': { value: 90, status: 'ready' } } } } };
  assert.deepEqual(Array.from(model.trackerResultRows(['B', 'C', 'A'], snapshot, [], { period: '1D', descending: false }, true, 101)), ['A', 'B', 'C']);
  assert.deepEqual(Array.from(model.trackerResultRows(['A', 'C', 'B'], snapshot, [], { period: '1D', descending: true }, true, 101)), ['B', 'A', 'C']);
});

test('watchlist selection is read-only, separates markets and excludes unsupported members', async () => {
  const app = tracker({ lists: [{ id: 'mine', name: 'Karma', symbols: [{ market_type: 'BIST', symbol: 'PAY01' },
    { market_type: 'Kripto', symbol: 'BTCUSDT' }, { market_type: 'BIST', symbol: 'NOTSUPPORTED' }] }] });
  let tree = app.render();
  nodes(tree).find(node => node.props['aria-label'] === 'İzleme listesi').props.onChange({ target: { value: 'mine' } });
  tree = app.render();
  assert.equal(symbolRows(tree).length, 1); assert.match(text(symbolRows(tree)[0]), /PAY01/);
  assert.match(text(tree), /1 liste üyesi/);
  button(tree, 'Kripto').props.onClick(); tree = app.render();
  assert.equal(symbolRows(tree).length, 1); assert.match(text(symbolRows(tree)[0]), /BTCUSDT/);
  const signal = new AbortController().signal;
  await app.queries.findLast(query => query.queryKey[0] === 'rsi-tracker-watchlists').queryFn({ signal });
  assert.deepEqual(app.requests, [['watchlists', signal]]);
});

test('global filter and sort use server rows from outside the former page', async () => {
  const app = tracker({ serverPage: criteria => criteria.filters.length ? {
    total: 53, pages: 1, page: 0, matched: 1, candidates: 53, evaluated: 17, symbols: ['PAY52'],
  } : undefined });
  let tree = app.render();
  button(tree, 'RSI koşulu ekle').props.onClick(); tree = app.render();
  nodes(tree).find(node => node.props['aria-label'] === 'RSI koşulu 1 en çok').props.onChange({ target: { value: '30' } });
  tree = app.render();
  assert.equal(symbolRows(tree).length, 1);
  assert.match(text(tree), /17 \/ 53 sembolde/);
  assert.match(text(symbolRows(tree)[0]), /PAY52/);
  nodes(tree).find(node => node.props['aria-label']?.startsWith('Tüm sonuçları RSI ')).props.onClick();
  tree = app.render();
  await app.queries.at(-1).queryFn({ signal: undefined });
  assert.deepEqual(Array.from(app.requests.at(-1)[3]), symbols);
  assert.equal(app.requests.at(-1)[6].filters[0].maximum, 30);
  assert.equal(app.requests.at(-1)[6].sort.period, '15m');
  button(tree, 'RSI koşullarını temizle').props.onClick(); tree = app.render();
  assert.equal(symbolRows(tree).length, 25);
});

test('URL serialization, readiness summary, alarm links, presets and CSV export stay safe and exact', () => {
  const encoded = model.serializeTrackerUrlState({
    market: 'Kripto', search: 'BTC', descending: true, page: 2, size: 100, listId: 'list-1',
    filters: [{ period: '1D', min: '0', max: '30' }], sort: { period: '15m', descending: false },
  });
  const parsed = model.parseTrackerUrlState(`?${encoded}`);
  assert.equal(parsed.market, 'Kripto');
  assert.equal(parsed.search, 'BTC');
  assert.equal(parsed.descending, true);
  assert.equal(parsed.page, 2);
  assert.equal(parsed.size, 100);
  assert.equal(parsed.listId, 'list-1');
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.filters)), [{ period: '1D', min: '0', max: '30' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.sort)), { period: '15m', descending: false });
  assert.equal(model.parseTrackerUrlState('?market=INVALID&page=-3&filters=BAD:1:2,1D:999:0').market, undefined);

  assert.equal(model.trackerAlarmHref('THYAO', 'BIST'), '/alarms?symbol=THYAO&market=BIST');
  const summary = model.summarizeRsiCells(['A', 'B'], {
    rows: {
      A: { source_time: 100, price: 10, cells: { '15m': { status: 'ready', value: 25, bar_time: 90 }, '1D': { status: 'insufficient', value: null, bar_time: null } } },
      B: { source_time: null, price: null, cells: { '15m': { status: 'waiting', value: null, bar_time: null }, '1D': { status: 'candle', value: 55, bar_time: 80 } } },
    },
  }, ['15m', '1D']);
  assert.deepEqual(JSON.parse(JSON.stringify(summary)), {
    total: 4, numeric: 2, ready: 1, stale: 0, candle: 1, retained: 0, waiting: 1, insufficient: 1, other: 0, percent: 75,
  });

  const csv = model.buildTrackerCsv(['THYAO', '=CMD'], 'BIST', { THYAO: { price: 312.5, change: 1.25 } }, {
    rows: { THYAO: { source_time: 100, price: 312.5, cells: { '1D': { status: 'ready', value: 28.456, bar_time: 90 } } } },
  }, ['1D']);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /THYAO,BIST,312\.5,1\.25,28\.46/);
  assert.match(csv, /'=CMD,BIST,,,/);

  const app = tracker({ rsiRows: { PAY00: { source_time: 1794651000, cells: { '1D': { value: 22, status: 'ready' } } } },
    serverPage: selection => selection.filters.length ? { total: 53, matched: 1, candidates: 53, evaluated: 1, pages: 1, page: 0, symbols: ['PAY00'] } : undefined,
  });
  let tree = app.render();
  assert.match(text(tree), /1 \/ 400 hücre sayısal/);
  button(tree, 'Aşırı satım (1G ≤ 30)').props.onClick(); tree = app.render();
  assert.equal(symbolRows(tree).length, 1);
  assert.match(text(symbolRows(tree)[0]), /PAY00/);
});

test('last records survive a timeout with labels and never satisfy a live filter', () => {
  const last = { value: 23, bar_time: 1794614400, received_at: 1794651000, kind: 'closed' };
  const row = { source_time: null, price: null, session_ended: true,
    last_price: { value: 42, source_time: 1794651000, received_at: 1794651001 },
    cells: { '1D': { value: null, status: 'waiting', last } } };
  const snapshot = { rows: { PAY00: row } };
  const app = tracker({ rsiRows: snapshot.rows, rsiQuery: { isError: true, error: { status: 408 } } });
  const tree = app.render();
  assert.match(text(tree), /23Son kapanış · Veri hazırlanıyor/);
  assert.match(text(tree), /42Son kayıt/);
  assert.match(text(tree), /RSI isteği zaman aşımına uğradı/);
  const summary = model.summarizeRsiCells(['PAY00'], snapshot, ['1D']);
  assert.equal(summary.numeric, 1);
  assert.equal(summary.retained, 1);
  assert.equal(summary.ready, 0);
  assert.equal(summary.percent, 0);
  assert.equal(model.trackerResultRows(['PAY00'], snapshot, [{ period: '1D', min: '', max: '30' }], null, true, 1794651001).length, 0);
  assert.match(model.buildTrackerCsv(['PAY00'], 'BIST', {}, snapshot, ['1D']), /23\.00,Son kapanış/);
});

test('persisted closes identify their source in the tracker and export', () => {
  const source = 'licensed-fixture';
  const barEnd = 1794651000;
  const row = { source_time: null, price: null,
    last_price: { value: 42, source_time: barEnd, received_at: barEnd + 1, kind: 'closed', source },
    cells: { '1D': { value: null, status: 'waiting',
      last: { value: 23, bar_time: 1794614400, bar_end: barEnd, received_at: barEnd + 1, kind: 'closed', source } },
    '2D': { value: null, status: 'waiting', closed_status: 'insufficient', closed_source: source } } };
  const snapshot = { rows: { PAY00: row }, closed_source: source };
  const tree = tracker({ rsiRows: snapshot.rows, rsiQuery: { data: snapshot } }).render();
  assert.match(text(tree), /42Son kapanış/);
  assert.match(text(tree), /Kapanış geçmişi yetersiz/);
  assert.match(text(tree), /Kapanış kaynağı · licensed-fixture/);
  assert.ok(nodes(tree).some(node => node.type === 'td' && node.props.title?.includes('Kaynak licensed-fixture')));
  const csv = model.buildTrackerCsv(['PAY00'], 'BIST', {}, snapshot, ['1D']);
  assert.match(csv, /RSI 1D Kaynak/);
  assert.ok(csv.includes(`23.00,Son kapanış · Veri hazırlanıyor,${model.rsiSourceTime(barEnd)},${source}`));
});

test('the BIST table and CSV pin prices and percentages despite another market summary', () => {
  const row = { last_price: { value: 42, source_time: 1794651000, kind: 'closed' }, change_pct: 1.25, cells: {} };
  const data = { snapshot_id: 'a'.repeat(32), observed_at: 1794651001, rows: {
    PAY00: row, PAY01: { ...row, price: 74.5, change_pct: -50, adjustment_unverified: true },
  } };
  const bistQuote = {
    'PAY00.IS': { value: 812.75, change: 5.34 }, 'PAY02.IS': { value: 999, change: 17 },
  };
  const app = tracker({ rsiQuery: { data }, bistQuote });
  const view = app.render();
  assert.match(text(view), /42Son kapanış1,25%/);
  assert.doesNotMatch(text(view), /812,75|999|5,34%|17%|-50%/);
  button(view, 'Gecikmeli günlük fiyat').props.onClick();
  const withSummary = app.render();
  assert.match(text(withSummary), /Gecikmeli özet 812,75/);
  assert.doesNotMatch(text(withSummary), /5,34%|17%|-50%/);
  button(withSummary, 'CSV indir').props.onClick();
  assert.match(app.csv(), /PAY00,BIST,42,1\.25,/);
  assert.match(app.csv(), /PAY01,BIST,74\.5,,/);
  assert.match(app.csv(), /PAY02,BIST,,,/);
  assert.doesNotMatch(app.csv(), /812\.75|999|-50\.00/);
});

test('Han Spot pairs are included in tracker results without an unsupported live stream', () => {
  const name = '\u725b\u6765USDT';
  const app = tracker({ responses: { Kripto: { data: { symbols: [name, 'BTCUSDT', '/'+name] } } } });
  button(app.render(), 'Kripto').props.onClick();
  const tree = app.render();
  assert.equal(symbolRows(tree).length, 2);
  assert.ok(text(tree).includes(name));
  assert.ok(text(tree).includes('Yaln\u0131z kapan\u0131\u015f verisi'));
  assert.deepEqual(app.streams.at(-1).values, ['BTCUSDT']);
});

test('BIST archive highlights the session date and distinguishes missing intraday, old and current closes', () => {
  const point = {source:'bist_archive',current:true,value:23.25,kind:'closed'};
  const row = {archive_date:'2026-12-25',archive_current:true,last_price:{source:'bist_archive',value:321.75,kind:'closed'},
    change_pct:1.5,cells:{'1D':{status:'unavailable',last:point},'15m':{status:'unavailable',closed_source:'bist_daily_only'}}};
  const page = tracker({rsiQuery:{data:{archive_date:row.archive_date,archive_current:true,source:null,rows:{PAY00:row}}}});
  const tree = page.render();
  const view = text(tree);
  const hint = nodes(tree).find(node => node.props.items?.[1]?.label === 'Sayısal Hücre').props.items[1].hint;
  assert.match(view,/Gün sonu · 25.12.2026/);
  assert.match(view,/321,75/);
  assert.match(hint,/1 son seans · 0 eski/);
  assert.doesNotMatch(hint,/%[0-9]+ hazır/);
  assert.match(view,/23,25/);
  assert.match(view,/Gün içi veri yok/);
  assert.doesNotMatch(view,/gecikmeli kaynak yapılandırılmadı/);
  assert.equal(model.rsiDisplayStatus({last:{...point,current:false}},true),'Eski kapanış');
  assert.equal(model.rsiDisplayStatus({closed_source:'bist_no_trade'},true),'Kayıt yok');
});


test('row opens the summary while chart, alarm and AI shortcuts retain the selected symbol', () => {
  const app = tracker();
  const row = symbolRows(app.render())[0];
  assert.deepEqual(nodes(row).filter(n => n.type === 'a').map(n => n.props.href), [
    '/chart?symbol=PAY00&market=BIST', '/alarms?symbol=PAY00&market=BIST', '/ai?symbol=PAY00&market=BIST',
  ]);
  button(row, 'PAY00').props.onClick();
  const detail = nodes(app.render()).find(n => n.type === 'dialog');
  assert.equal(detail.props.symbol, 'PAY00');
  detail.props.onDismiss();
  assert.equal(nodes(app.render()).some(n => n.type === 'dialog'), false);
});

test('calculation mode changes the snapshot request, preserves readiness/poll interval, and syncs URL', async () => {
  const explicitCells = {
    PAY00: {
      cells: {
        '4h': { status: 'candle', value: null, last: { kind: 'closed', source: 'binance_spot', value: 48, warmup_short: true, warmup_bars: 32 } },
        '1D': { status: 'candle', value: null, last: { kind: 'candle', source: 'binance_spot', value: 52 } },
      },
    },
  }
  const summary = model.summarizeRsiCells(['PAY00'], { rows: explicitCells }, ['4h', '1D'])
  assert.equal(summary.numeric, 2)
  assert.equal(summary.candle, 2)
  assert.equal(summary.retained, 0)
  assert.equal(summary.waiting, 0)
  assert.equal(summary.percent, 100)
  assert.equal(model.trackerPollInterval({ rows: explicitCells }, 1_000, 6_000), 120_000)
  assert.equal(model.rsiDisplayStatus(explicitCells.PAY00.cells['4h'], false), 'Son kapanış')
  assert.equal(model.rsiDisplayStatus(explicitCells.PAY00.cells['1D'], false), 'Gelişen · canlı')

  const devUrl = model.serializeTrackerUrlState({
    market: 'Kripto', mode: 'developing', search: '', descending: false, page: 0, listId: '', filters: [], sort: null,
  })
  assert.equal(devUrl, 'market=Kripto&mode=developing')
  assert.equal(model.parseTrackerUrlState(`?${devUrl}`).mode, 'developing')
  const closedUrl = model.serializeTrackerUrlState({
    market: 'BIST', mode: 'closed', search: '', descending: false, page: 0, listId: '', filters: [], sort: null,
  })
  assert.equal(closedUrl, 'market=BIST')

  const app = tracker({ rsiRows: explicitCells })
  const tree = app.render()
  const selector = nodes(tree).find(node => node.props['aria-label'] === 'RSI hesap türü')
  assert.equal(selector.props.value, 'closed')
  assert.ok(nodes(tree).some(node => node.props.title?.includes('32 mum')))
  selector.props.onChange({target: {value: 'developing'}})
  app.render()
  await app.queries.at(-1).queryFn({signal: undefined})
  assert.equal(app.requests.at(-1).at(-1), 'developing')
})
