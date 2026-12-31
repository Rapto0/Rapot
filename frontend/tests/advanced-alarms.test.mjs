import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

function load(path, imports = {}, globals = {}) {
  const context = vm.createContext({ exports: {}, structuredClone, URLSearchParams, Error, setInterval: () => 1, clearInterval() {}, ...globals,
    require(name) { assert.ok(Object.hasOwn(imports, name), `Unexpected import ${name}`); return imports[name]; } });
  vm.runInContext(ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, context);
  return context.exports;
}
const plain = value => JSON.parse(JSON.stringify(value));
const form = load('../src/lib/advanced-alarm-form.ts');
const listHelpers = load('../src/lib/server-watchlists.ts');
const customPresets = load('../src/lib/custom-indicator-presets.ts');
const alarmEventFeed = fetchAdvancedEvents => load('../src/lib/advanced-alarm-events.ts', {
  '@/lib/api/advanced-alarms-api': { fetchAdvancedEvents },
  '@/lib/chart-route': load('../src/lib/chart-route.ts'),
});
const eventRow = (id, delivery_status = 'not_requested') => ({
  id, delivery_status, rule_name: 'Örnek alarm', symbol: 'THYAO', value: 310,
});

test('live notifications coalesce history catch-up, deduplicate toasts and drop obsolete session work', async () => {
  const calls = [], messages = [], timers = new Map();
  let receive, ready, cleanup, timer = 0;
  const feed = { watchAlarms(onNotice, onReady) {
    receive = onNotice; ready = onReady;
    return () => calls.push(['released']);
  } };
  const queryClient = {
    getQueryState: () => ({ fetchStatus: 'idle' }), getQueryData: () => undefined,
    invalidateQueries: async filter => calls.push(['invalidate', plain(filter)]),
    refetchQueries: async filter => calls.push(['incremental', plain(filter)]),
  };
  const { AlarmLiveNotifications } = load('../src/components/alarms/alarm-live-notifications.tsx', {
    react: { useContext: () => feed, useEffect: fn => { cleanup = fn(); } },
    '@tanstack/react-query': { useQueryClient: () => queryClient },
    '@/components/ui/toast': { useToast: () => ({ addToast: toast => messages.push(plain(toast)) }) },
    '@/lib/advanced-alarm-events': alarmEventFeed(() => {}),
    '@/lib/hooks/use-binance-ticker': { BinanceTickerContext: {} },
    '@/lib/hooks/use-session': { useSession: () => ({ user: { is_admin: true, username: 'tester' }, expiresAt: 123 }) },
    '@/lib/alarm-sound': { enableAlarmSoundOnInteraction: () => () => {}, playAlarmSound: () => {} },
  }, { window: { setTimeout(fn) { timers.set(++timer, fn); return timer; }, clearTimeout(id) { timers.delete(id); } } });
  AlarmLiveNotifications();
  ready();
  const event = { id: 1, rule_name: 'Fiyat eşiği', symbol: 'BTCUSDT', market: 'Kripto', timeframe: '4h', refresh_history: false };
  receive(event);
  receive(event);
  assert.equal(timers.size, 1);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].link.href, '/chart?symbol=BTCUSDT&market=Kripto&timeframe=4h');
  const flush = [...timers.values()][0]; timers.clear(); flush();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls[0], ['invalidate', { exact: true, queryKey: ['advanced-alarm-events', 'tester', 123] }]);
  receive({ ...event, id: 2 });
  cleanup();
  assert.equal(timers.size, 0);
  assert.deepEqual(calls.at(-1), ['released']);
});

test('advanced transport retains auth core, cancellation, revisions and escaped identifiers', async () => {
  const calls = [];
  const api = load('../src/lib/api/advanced-alarms-api.ts', { './core': {
    API_BASE_URL: '/api', fetchApi: async (...args) => { calls.push(args); return {}; },
  } });
  const signal = new AbortController().signal;
  await api.fetchAdvancedAlarms(signal);
  await api.fetchAdvancedAlarmStatus(signal);
  await api.fetchAdvancedEvents(undefined, signal);
  await api.fetchAdvancedEvents(101, signal);
  await api.saveAdvancedAlarm({ revision: 3 }, 'a/b');
  await api.removeAdvancedAlarm('a/b');
  await api.saveServerWatchlist({ name: 'test', symbols: [] }, 'x?y');
  assert.deepEqual(calls.map(x => x[0]), ['/api/advanced-alarms', '/api/advanced-alarms/status', '/api/advanced-alarms/events?limit=100', '/api/advanced-alarms/events?limit=100&after_id=101', '/api/advanced-alarms/a%2Fb', '/api/advanced-alarms/a%2Fb', '/api/advanced-alarms/watchlists/x%3Fy']);
  assert.equal(calls[0][1].signal, signal);
  assert.equal(calls[2][1].signal, signal);
  assert.equal(calls[4][1].method, 'PUT');
  assert.equal(JSON.parse(calls[4][1].body).revision, 3);
});

test('the event feed starts at the newest 100 and advances from its last successful ID', async () => {
  const signal = new AbortController().signal;
  const requests = [];
  const events = Array.from({ length: 100 }, (_, index) => eventRow(200 - index));
  const replies = [
    { events, next_after_id: 200, has_more: true },
    { events: [], next_after_id: 200, has_more: false },
    new Error('feed offline'),
    { events: [eventRow(205), eventRow(209)], next_after_id: 209, has_more: false },
    { events: [], next_after_id: 209, has_more: false },
  ];
  const { readAdvancedAlarmEventFeed: read } = alarmEventFeed(async (cursor, requestSignal) => {
    requests.push(cursor);
    assert.equal(requestSignal, signal);
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return reply;
  });
  const snapshot = await read(undefined, signal, 0);
  assert.equal(await read(snapshot, signal, 5000), snapshot);
  await assert.rejects(read(snapshot, signal, 10_000), /feed offline/);
  const updated = await read(snapshot, signal, 15_000);
  assert.equal(updated.events.length, 100);
  assert.deepEqual(Array.from(updated.events.slice(0, 3), event => event.id), [209, 205, 200]);
  assert.equal(updated.events.at(-1).id, 103);
  assert.equal(await read(updated, signal, 20_000), updated);
  assert.deepEqual(requests, [undefined, 200, 200, 200, 209]);
});

test('delivery reconciliation refreshes old rows and recovery jumps to the newest page after a burst', async () => {
  const signal = new AbortController().signal;
  const requests = [];
  const replies = [
    { events: [eventRow(7, 'pending')], next_after_id: 7, has_more: false },
    { events: [], next_after_id: 7, has_more: false },
    { events: [eventRow(7, 'sent')], next_after_id: 7, has_more: false },
    { events: [eventRow(8)], next_after_id: 107, has_more: true },
    { events: [eventRow(199), eventRow(198)], next_after_id: 199, has_more: true },
    { events: [], next_after_id: 0, has_more: false },
  ];
  const { readAdvancedAlarmEventFeed: read } = alarmEventFeed(async cursor => {
    requests.push(cursor);
    return replies.shift();
  });
  const snapshot = await read(undefined, signal, 0);
  assert.equal(await read(snapshot, signal, 29_999), snapshot);
  const delivered = await read(snapshot, signal, 30_000);
  assert.equal(delivered.events[0].delivery_status, 'sent');
  const caughtUp = await read(delivered, signal, 35_000);
  assert.deepEqual(Array.from(caughtUp.events, event => event.id), [199, 198]);
  const empty = await read(caughtUp, signal, 95_000);
  assert.equal(empty.events.length, 0);
  assert.equal(empty.nextAfterId, 0);
  assert.deepEqual(requests, [undefined, 7, undefined, 7, undefined, undefined]);
});

test('minute alarms preserve compound multi-timeframe conditions and default Telegram off', () => {
  const draft = { ...form.emptyAdvancedDraft('technical'), name: ' Çoklu koşul ', bist: 'thyao.IS THYAO,ASELS', timeframe: '1m',
    condition: { op: 'and', children: [form.defaultLeaf(), { op: 'gt', left: { field: 'ema', period: 20, timeframe: '1d' }, right: { field: 'ema', period: 50, timeframe: '1d' } }] } };
  const payload = form.writeFromAdvancedDraft(draft);
  assert.equal(payload.name, 'Çoklu koşul');
  assert.equal(payload.timeframe, '1m');
  assert.equal(payload.notify_telegram, false);
  assert.deepEqual(plain(payload.symbols), [{ symbol: 'THYAO', market_type: 'BIST' }, { symbol: 'ASELS', market_type: 'BIST' }]);
  assert.equal(payload.condition.children[1].left.timeframe, '1d');
  draft.condition.children[1].left.period = 100;
  assert.equal(payload.condition.children[1].left.period, 20);
  assert.equal(Object.hasOwn(payload, 'expires_at'), false);
});

test('invalid thresholds, recursive groups and empty watchlists cannot be submitted', () => {
  const draft = { ...form.emptyAdvancedDraft(), name: 'x', bist: 'THYAO' };
  assert.throws(() => form.writeFromAdvancedDraft({ ...draft, condition: { ...draft.condition, right: NaN } }), /sayı/);
  assert.throws(() => form.writeFromAdvancedDraft({ ...draft, cooldown_seconds: 0 }), /bekleme/);
  assert.throws(() => form.writeFromAdvancedDraft({ ...draft, scope: 'watchlist' }), /liste/);
  const cyclic = { op: 'and', children: [] }; cyclic.children.push(cyclic);
  assert.throws(() => form.validateTree(cyclic), /4 seviye/);
  assert.throws(() => form.validateTree({ op: 'or', children: Array.from({ length: 33 }, () => form.defaultLeaf()) }), /32/);
  assert.throws(() => form.parseAlarmSymbols('', 'ETHBTC'), /USDT/);
});

test('all BIST and saved watchlists use server scopes without hidden frozen membership', () => {
  assert.equal(form.emptyAdvancedDraft('watchlist').scope, 'watchlist');
  const draft = { ...form.emptyAdvancedDraft('watchlist'), scope: 'all_bist', name: 'Evren', bist: 'IGNORED' };
  const all = form.writeFromAdvancedDraft(draft);
  assert.equal(all.scope, 'all_bist');
  assert.deepEqual(plain(all.symbols), []);
  const list = form.writeFromAdvancedDraft({ ...draft, scope: 'watchlist', watchlist_id: 'server-list' }, 4);
  assert.equal(list.watchlist_id, 'server-list');
  assert.equal(list.revision, 4);
});

test('large watchlist parsing never silently truncates or changes symbol identity', () => {
  const symbols = Array.from({ length: 2000 }, (_, i) => `SYM${i}`);
  assert.equal(form.parseAlarmSymbols(symbols.join(','), '').length, 2000);
  assert.throws(() => form.parseAlarmSymbols([...symbols, 'OVER'].join(','), ''), /2.000/);
});

const allElements = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(allElements)] : [];
const text = node => Array.isArray(node) ? node.map(text).join('') : React.isValidElement(node) ? text(node.props.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '';

function harness({ allowed = true, ruleRows = [], listRows = [], localLists = [], searchParams = '', marketStatus = {}, eventQuery = { data: { events: [] } }, symbolLoader = async () => ({ symbols: [] }) } = {}) {
  const states = [], requests = [], queries = [], invalidations = [];
  const effectDeps = [];
  let cursor = 0, effectCursor = 0, effects = [], dirty = false, tree;
  const runtime = { running: true, last_cycle_at: new Date().toISOString(), last_error: null, evaluation: { total: 3000, checked: 2500, ready: 2100, backlog: 500 }, market: { tracked_symbols: 600, fresh_symbols: 580, state: 'connected', ...marketStatus }, delivery: { pending: 4, sent: 10, failed: 0 }, telegram_configured: true };
  const queryData = {
    'advanced-alarms': { rules: ruleRows, usage: { price: 1000, technical: 1000, watchlist: 1000 }, runtime },
    'advanced-alarm-status': runtime, 'advanced-alarm-watchlists': { watchlists: listRows },
  };
  const hooks = {
    useState(initial) { const index = cursor++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], next => { const value = typeof next === 'function' ? next(states[index]) : next; dirty ||= !Object.is(value, states[index]); states[index] = value; }]; },
    useRef(value) { const index = cursor++; states[index] ??= { current: value }; return states[index]; },
    useMemo(fn) { return fn(); }, useEffect(callback, deps) { const index = effectCursor++; if (!effectDeps[index] || deps.some((value, i) => !Object.is(value, effectDeps[index][i]))) { effectDeps[index] = deps; effects.push(callback); } },
  };
  const api = Object.fromEntries(['fetchAdvancedAlarms', 'fetchAdvancedAlarmStatus', 'fetchAdvancedEvents', 'fetchServerWatchlists', 'removeAdvancedAlarm', 'removeServerWatchlist', 'saveAdvancedAlarm', 'saveServerWatchlist'].map(name => [name, async (...args) => { requests.push({ name, args }); const result = { ...args[0], id: 'saved', revision: 1, category: args[0]?.category ?? 'price' }; if (name === 'saveServerWatchlist') queryData['advanced-alarm-watchlists'] = { watchlists: [...listRows, result] }; return result; }]));
  const componentModule = load('../src/components/alarms/advanced-alarm-center.tsx', {
    react: { ...React, ...hooks }, 'react/jsx-runtime': jsxRuntime, 'next/link': { default: 'a' },
    '@tanstack/react-query': {
      useQuery(options) { queries.push(options); const key = options.queryKey[0]; return { data: queryData[key], isError: false, isLoading: false, refetch: async () => ({}), ...(key === 'advanced-alarm-events' && eventQuery) }; },
      useQueryClient() { return { invalidateQueries: async options => invalidations.push(plain(options)) }; },
    },
    'lucide-react': Object.fromEntries(['Activity', 'Bell', 'List', 'Pencil', 'Plus', 'RefreshCw', 'Trash2'].map(x => [x, 'svg'])),
    '@/components/ui/action-dialog': { ActionDialog: 'dialog' }, '@/components/ui/button': { Button: 'button' }, '@/components/ui/input': { Input: 'input' }, '@/components/ui/page-shell': { PageShell: 'main' }, '@/components/ui/select': { Select: 'select' },
    '@/components/alarms/condition-builder': { ConditionBuilder: 'condition-builder' },
    '@/components/alarms/alarm-symbol-picker': { AlarmSymbolPicker: 'alarm-symbol-picker' },
    '@/components/alarms/alarm-sound-setting': { AlarmSoundSetting: 'alarm-sound-setting' },
    '@/components/alarms/alarm-simulation-panel': { AlarmSimulationPanel: 'alarm-simulation-panel' },
    '@/components/dashboard/bist-session-status': { BistSessionStatus: () => null },
    '@/lib/hooks/use-session': { useSession: () => allowed ? { user: { username: 'admin', is_admin: true }, expiresAt: 1000 } : null },
    '@/lib/api/core': { ApiError: class ApiError extends Error {} },
    '@/lib/api/client': Object.fromEntries(['fetchBistSymbols', 'fetchCryptoSymbols'].map(name => [name, async () => { requests.push({ name, args: [] }); return symbolLoader(name); }])),
    '@/lib/api/advanced-alarms-api': api, '@/lib/advanced-alarm-events': alarmEventFeed(api.fetchAdvancedEvents), '@/lib/advanced-alarm-form': form,
    '@/lib/server-watchlists': listHelpers,
    '@/lib/custom-indicator-presets': customPresets,
    '@/lib/watchlist-alarms': { loadStoredWatchlists: () => localLists, loadStoredScannerWatchlists: () => [] },
  }, { window: { location: { search: searchParams } } });
  function render() { let rounds = 0; do { assert.ok(++rounds < 10, 'Effects must settle'); cursor = 0; effectCursor = 0; effects = []; dirty = false; tree = componentModule.AdvancedAlarmCenter(); effects.forEach(effect => effect()); } while (dirty); return tree; }
  render();
  return { render, requests, queries, invalidations, elements: () => allElements(tree), text: () => text(tree) };
}

test('automatic BIST monitoring distinguishes a delayed observation from a missing one', () => {
  const view = harness({ marketStatus: { state: 'delayed', delayed: { latest_end: '2026-12-29T09:00:00Z', eligible_symbols: 611 } } });
  assert.match(view.text(), /En az 15 dk gecikmeli/);
  assert.match(view.text(), /12:00/);
  assert.match(view.text(), /611/);
  assert.match(harness({ marketStatus: { state: 'delayed' } }).text(), /Yeni seans verisi bekleniyor/);
  assert.deepEqual(view.requests, []);
});

test('provider pause is visible outside collapsed details and does not alter saved alarms', () => {
  const view = harness({ marketStatus: { state: 'provider_paused' } });
  const banner = view.elements().find(element => element.props.role === 'alert' && /BIST canlı veri kaynağı/.test(text(element)));
  assert.ok(banner);
  assert.match(text(banner), /alarmlar değerlendirme yapamıyor/);
  const detailElements = view.elements().filter(element => element.type === 'details').flatMap(allElements);
  assert.ok(!detailElements.includes(banner));
  assert.deepEqual(view.requests, []);
  assert.doesNotMatch(harness().text(), /BIST canlı veri kaynağı yapılandırılmadı/);
  assert.doesNotMatch(harness({ allowed: false, marketStatus: { state: 'provider_paused' } }).text(), /BIST canlı veri kaynağı yapılandırılmadı/);
});

test('blocked BIST source does not advertise active delayed evaluation', () => {
  const view = harness({ marketStatus: { state: 'rights_pending', delayed: { permitted: false } } });
  assert.match(view.text(), /BIST alarm verisi için kaynak izni bekleniyor/);
  assert.doesNotMatch(view.text(), /BIST · En az 15 dk gecikmeli/);
});

test('custom worker status separates pending results from standard chart history and cache totals', () => {
  const view = harness({ marketStatus: { history_ready: 99, custom_indicators: {
    running: true, configured: 3, blocked_configurations: 2, requested_rule_symbols: 20, pending_or_stale_rule_symbols: 7,
    results: 50, oldest_result_age_seconds: 85, last_cycle_seconds: 0, refresh_target_seconds: 30,
    last_completed_at: '2026-10-13T10:00:00Z', last_error: 'Kaynak verisi bekleniyor',
  } } });
  const card = view.elements().find(element => element.props['aria-label'] === 'Özel gösterge hesapları');
  assert.match(text(card), /Çalışıyor/);
  assert.match(text(card), /İstenen kural \/ sembol hesabı: 20/);
  assert.match(text(card), /Bekleyen veya bayat hesap: 7/);
  assert.match(text(card), /Kapasiteye takılan ayar kümesi: 2/);
  assert.match(text(card), /bu çıktıları kullanan alarmlar çalışmaz/);
  assert.match(text(card), /En fazla 256 farklı etkin hesap ayarı/);
  assert.match(text(card), /Önbellekteki hesap kaydı: 50/);
  assert.match(text(card), /Son hesaplama süresi: 0 sn/);
  assert.match(text(card), /En eski sonuç yaşı: 85 sn/);
  assert.match(text(card), /gelen canlı fiyatlarla değerlendirilir/);
  assert.doesNotMatch(text(card), /99/);
  assert.match(view.text(), /Hazır standart mum serisi: 99/);
  assert.ok(allElements(card).some(element => element.props.role === 'alert' && element.props.children === 'Kaynak verisi bekleniyor'));
});

test('unreported custom worker counters remain unknown rather than appearing healthy and empty', () => {
  const view = harness();
  const card = view.elements().find(element => element.props['aria-label'] === 'Özel gösterge hesapları');
  assert.match(text(card), /Durum bekleniyor/);
  assert.match(text(card), /Bekleyen veya bayat hesap: —/);
  assert.match(text(card), /Kapasiteye takılan ayar kümesi: —/);
  assert.match(text(card), /Canlı fiyat kuyruğu: — \/ —/);
  assert.doesNotMatch(text(card), /Çalışıyor/);
  assert.doesNotMatch(text(card), /bu çıktıları kullanan alarmlar çalışmaz/);
});

test('reported zero blocked configurations is visible without an inactive-alarm warning', () => {
  const view = harness({ marketStatus: { custom_indicators: { blocked_configurations: 0 } } });
  const card = view.elements().find(element => element.props['aria-label'] === 'Özel gösterge hesapları');
  assert.match(text(card), /Kapasiteye takılan ayar kümesi: 0/);
  assert.doesNotMatch(text(card), /bu çıktıları kullanan alarmlar çalışmaz/);
});

test('leased native coverage separates required periods from physical charts and fresh signals', () => {
  const view = harness({ marketStatus: { custom_indicators: {
    native_subscription_policy: 'daily_anchor_native_leases',
    native_subscriptions_admitted: 8050, native_subscriptions_requested: 8050,
    native_subscriptions_registered: 933, native_subscriptions_pending: 16,
    native_persistent_subscriptions: 805, native_physical_capacity: 2000,
    native_lease_active: 128, native_lease_certified: 6000, native_lease_pending: 1117,
    native_lease_refused: 128, native_lease_anchor_blocked: 90, native_lease_retry_waiting: 20, compiled_configurations: 701,
  } } });
  const card = view.elements().find(element => element.props['aria-label'] === 'Günlük ve uzun periyot takibi');
  assert.ok(card);
  assert.match(text(card), /Planlanan \/ istenen sembol-periyot: 8.050 \/ 8.050/);
  assert.match(text(card), /Sürekli takip için günlük \/ gün içi seri: 805/);
  assert.match(text(card), /Açık mum aboneliği \/ sınır: 933 \/ 2.000/);
  assert.match(text(card), /Abonelik açılışı bekleyen: 16/);
  assert.match(text(card), /Geçici uzun periyot kontrolü: 128/);
  assert.match(text(card), /Güncel günlük mumla doğrulanan uzun periyot: 6.000/);
  assert.match(text(card), /Doğrulama bekleyen uzun periyot: 1.117/);
  assert.match(text(card), /Kullanılamayan uzun periyot: 128/);
  assert.match(text(card), /Günlük verisi reddedilen uzun periyot: 90/);
  assert.match(text(card), /Yeniden deneme bekleyen uzun periyot: 20/);
  assert.match(text(card), /Planlanan sembol-periyot sayısı açık abonelik sayısı değildir/);
  assert.match(view.text(), /Canlı hesap başlangıcı hazır: 701/);
  assert.match(view.text(), /Başlangıç hesabının hazır olması taze bir sinyal olduğu anlamına gelmez/);
  assert.doesNotMatch(view.text(), /Açılan \/ bekleyen abonelik/);
  assert.equal(view.requests.length, 0);
});

test('lease status appears only for the explicit policy and retains older backend counters', () => {
  for (const policy of [undefined, null, 'unknown_future_policy']) {
    const view = harness({ marketStatus: { custom_indicators: {
      native_subscription_policy: policy, native_lease_active: 128,
      native_subscriptions_admitted: 100, native_subscriptions_requested: 120,
      native_subscriptions_registered: 80, native_subscriptions_pending: 20,
    } } });
    assert.ok(!view.elements().some(element => element.props['aria-label'] === 'Günlük ve uzun periyot takibi'));
    assert.match(view.text(), /Planlanan \/ istenen seri: 100 \/ 120/);
    assert.match(view.text(), /Açılan \/ bekleyen abonelik: 80 \/ 20/);
  }
});

test('missing lease counters remain unknown while explicitly reported zero stays visible', () => {
  const view = harness({ marketStatus: { custom_indicators: {
    native_subscription_policy: 'daily_anchor_native_leases',
    native_lease_active: 0, native_lease_certified: NaN, native_lease_pending: '0',
    native_lease_refused: 0, native_physical_capacity: Infinity,
  } } });
  const card = view.elements().find(element => element.props['aria-label'] === 'Günlük ve uzun periyot takibi');
  assert.match(text(card), /Açık mum aboneliği \/ sınır: — \/ —/);
  assert.match(text(card), /Sürekli takip için günlük \/ gün içi seri: —/);
  assert.match(text(card), /Geçici uzun periyot kontrolü: 0/);
  assert.match(text(card), /Güncel günlük mumla doğrulanan uzun periyot: —/);
  assert.match(text(card), /Doğrulama bekleyen uzun periyot: —/);
  assert.match(text(card), /Kullanılamayan uzun periyot: 0/);
  assert.match(text(card), /Günlük verisi reddedilen uzun periyot: —/);
  assert.match(text(card), /Yeniden deneme bekleyen uzun periyot: —/);
  assert.doesNotMatch(text(card), /NaN|Infinity/);
});

test('logged-out alarm center does not request private feeds or create rules', () => {
  const view = harness({ allowed: false });
  assert.ok(view.queries.every(q => q.enabled === false));
  assert.equal(view.requests.length, 0);
  assert.match(view.text(), /giriş yap/);
});

test('UI reports measured backlog and quote coverage instead of claiming all data is ready', () => {
  const view = harness();
  assert.match(view.text(), /2.100 hazır \/ 2.500 kontrol/);
  assert.match(view.text(), /Toplam 3.000 eşleşme/);
  assert.match(view.text(), /Bekleyen kontrol: 500/);
  assert.match(view.text(), /580 güncel \/ 600/);
  const streamQueries = view.queries.filter(q => ['advanced-alarm-status', 'advanced-alarm-events'].includes(q.queryKey[0]));
  assert.ok(streamQueries.every(q => q.refetchInterval === 5000 && q.refetchIntervalInBackground === false));
  assert.ok(view.queries.every(q => q.refetchIntervalInBackground === false));
  assert.equal(view.queries.find(query => query.queryKey[0] === 'advanced-alarm-events').refetchInterval, 5_000);
  assert.equal(view.requests.length, 0);
});

test('the event panel distinguishes the first error, an empty feed and a refresh error', () => {
  const firstError = harness({ eventQuery: { isError: true } }).text();
  assert.match(firstError, /Olaylar yüklenemedi/);
  assert.doesNotMatch(firstError, /Henüz tetiklenen alarm yok/);
  assert.match(harness().text(), /Henüz tetiklenen alarm yok/);

  const retained = harness({ eventQuery: { isError: true, data: { events: [eventRow(7, 'sent')] } } }).text();
  assert.match(retained, /Son başarılı kayıtlar gösteriliyor/);
  assert.match(retained, /Telegram'a gönderildi · #7/);
});

test('manual event refresh invalidates only the active session feed', () => {
  const view = harness();
  view.elements().find(element => element.props['aria-label'] === 'Alarmları yenile').props.onClick();
  assert.deepEqual(view.invalidations, [{ queryKey: ['advanced-alarm-events', 'admin', 1000], exact: true }]);
});

test('rule cards show measured coverage, waiting reasons and a distinct paused or unmeasured state', () => {
  const rule = {
    ...form.writeFromAdvancedDraft({ ...form.emptyAdvancedDraft('price'), name: 'Fiyat kuralı', bist: 'THYAO' }),
    id: 'rule', enabled: true, state: 'error', total_symbols: 3, checked_this_tick: 2, ready_this_tick: 0,
    last_checked_at: '2026-11-28T08:00:00Z', last_error: 'Veri eski; taze fiyat bekleniyor.',
  };
  function render(overrides) {
    const row = { ...rule, ...overrides };
    const view = harness({ ruleRows: [row], eventQuery: { data: { events: [
      { ...eventRow(9, 'sent'), rule_id: 'rule' }, { ...eventRow(8, 'pending'), rule_id: 'rule' },
    ] } } });
    return renderToStaticMarkup(view.elements().find(element => element.props.rule === row));
  }
  assert.match(render({}), /Veri bekleniyor.*0 \/ 3 hazır · 2 kontrol edildi.*Son bekleme nedeni.*taze fiyat bekleniyor/);
  assert.doesNotMatch(render({}), /Kontrol sorunu/);
  assert.match(render({}), /Görünen son olay · Telegram&#x27;a gönderildi/);
  assert.match(render({ ready_this_tick: 1 }), /Veri kısmen hazır.*1 \/ 3 hazır · 2 kontrol edildi/);
  assert.match(render({ ready_this_tick: 3, checked_this_tick: 3, last_error: null }), /Veri hazır.*3 \/ 3 hazır/);
  assert.match(render({ enabled: false }), /Duraklatıldı/);
  assert.doesNotMatch(render({ enabled: false }), /Son turda|Son bekleme nedeni/);
  assert.match(render({ state: 'pending', total_symbols: undefined, last_checked_at: null, last_error: null }), /İlk kontrol bekleniyor/);
  assert.doesNotMatch(render({ ready_this_tick: 3 }), /Son turda|Veri hazır/);
});

test('saving is explicit and never silently enables Telegram', async () => {
  const view = harness();
  view.elements().find(e => e.type === 'button' && text(e).includes('Yeni alarm')).props.onClick(); view.render();
  const labelInput = label => allElements(view.elements().find(e => e.type === 'label' && text(e).startsWith(label))).find(e => e.type === 'input');
  labelInput('Alarm adı').props.onChange({ target: { value: 'Fiyat geçişi' } }); view.render();
  view.elements().find(e => e.type === 'alarm-symbol-picker' && e.props.market === 'BIST').props.onChange('THYAO'); view.render();
  assert.equal(view.requests.length, 0);
  await view.elements().find(e => e.type === 'form').props.onSubmit({ preventDefault() {} }); view.render();
  assert.equal(view.requests[0].name, 'saveAdvancedAlarm');
  assert.equal(view.requests[0].args[0].notify_telegram, false);
  assert.equal(view.requests[0].args[0].symbols[0].symbol, 'THYAO');
  assert.match(view.text(), /sunucuya kaydedildi/);
});


const mixedList = { id: 'server/list?one', name: 'Karma liste', revision: 3, symbols: [{ symbol: 'THYAO', market_type: 'BIST' }, { symbol: 'BTCUSDT', market_type: 'Kripto' }] };

test('server list links and drafts keep an encoded identity without copying members or posting an alarm', () => {
  assert.equal(listHelpers.serverWatchlistHref(mixedList.id), '/alarms?serverList=server%2Flist%3Fone&action=new');
  assert.equal(listHelpers.serverWatchlistHref(mixedList.id, 'detail'), '/alarms?serverList=server%2Flist%3Fone');
  assert.equal(listHelpers.serverWatchlistHref(mixedList.id, 'chart'), '/chart?serverList=server%2Flist%3Fone');
  for (const kind of ['price', 'technical']) {
    const draft = form.draftForWatchlist(mixedList, kind);
    const payload = form.writeFromAdvancedDraft({ ...draft, name: 'Koşul' });
    assert.equal(payload.category, 'watchlist');
    assert.equal(payload.scope, 'watchlist');
    assert.equal(payload.watchlist_id, mixedList.id);
    assert.deepEqual(plain(payload.symbols), []);
    assert.equal(payload.condition.left.field, kind === 'price' ? 'price' : 'rsi');
    assert.equal(payload.notify_telegram, false);
  }
});

test('a selected server-list link opens its draft exactly once and never mutates on navigation', () => {
  const view = harness({ listRows: [mixedList], searchParams: '?serverList=server%2Flist%3Fone&action=new' });
  assert.equal(view.requests.length, 0);
  assert.match(view.text(), /Yeni izleme listesi alarmı/);
  const listSelect = view.elements().find(e => e.type === 'select' && e.props.value === mixedList.id);
  assert.ok(listSelect);
  const nameLabel = view.elements().find(e => e.type === 'label' && text(e).startsWith('Alarm adı'));
  allElements(nameLabel).find(e => e.type === 'input').props.onChange({ target: { value: 'Benim taslağım' } });
  view.render(); view.render();
  assert.equal(view.elements().find(e => e.type === 'input' && e.props.value === 'Benim taslağım').props.value, 'Benim taslağım');
  assert.equal(view.requests.length, 0);
  const detail = harness({ listRows: [mixedList], searchParams: '?serverList=server%2Flist%3Fone' });
  assert.match(detail.text(), /Karma liste/);
  assert.ok(detail.elements().some(e => e.type === 'a' && e.props.href === listHelpers.serverWatchlistHref(mixedList.id, 'chart')));
  assert.equal(detail.elements().filter(e => e.type === 'form').length, 0);
});

test('missing server list never falls back to all BIST or creates an alarm', () => {
  const view = harness({ listRows: [mixedList], searchParams: '?serverList=missing&action=new' });
  assert.match(view.text(), /Seçilen sunucu listesi bulunamadı/);
  assert.equal(view.elements().filter(e => e.type === 'form').length, 0);
  assert.equal(view.requests.length, 0);
});

test('manual legacy import preserves mixed members and old data; saving opens only a new alarm draft', async () => {
  const old = { id: 'local-list', name: 'Eski liste', notes: 'Notlar korunur', alarmsEnabled: true, rows: [
    { kind: 'section', id: 'section-1', title: 'Bölüm' },
    { kind: 'symbol', rawSymbol: 'THYAO', marketType: 'BIST' },
    { kind: 'symbol', rawSymbol: 'BTCUSDT', marketType: 'Kripto' },
  ] };
  const before = JSON.stringify(old);
  const view = harness({ localLists: [old], searchParams: '?watchlist=local-list' });
  assert.equal(view.requests.length, 0);
  await view.elements().find(e => e.type === 'form').props.onSubmit({ preventDefault() {} }); view.render();
  assert.deepEqual(view.requests.map(x => x.name), ['saveServerWatchlist']);
  assert.deepEqual(plain(view.requests[0].args[0].symbols), mixedList.symbols);
  assert.equal(JSON.stringify(old), before);
  assert.match(view.text(), /Alarm taslağı hazır/);
  assert.match(view.text(), /Yeni izleme listesi alarmı/);
  assert.ok(view.elements().some(e => e.type === 'select' && e.props.value === 'saved'));
  const telegramLabel = view.elements().find(e => e.type === 'label' && text(e).startsWith('Telegram'));
  assert.equal(allElements(telegramLabel).find(e => e.type === 'input').props.checked, false);
});

test('list detail filters its alarms but supports adding further price and technical conditions', () => {
  const rules = ['first', 'second'].map((id, index) => ({ ...form.writeFromAdvancedDraft({ ...form.draftForWatchlist(mixedList), name: id }), id, revision: 1, state: 'pending', enabled: true, watchlist_id: index ? 'other' : mixedList.id }));
  const view = harness({ listRows: [mixedList], ruleRows: rules, searchParams: '?serverList=server%2Flist%3Fone' });
  assert.match(view.text(), /1 bağlı alarm/);
  assert.ok(view.elements().some(e => e.type === 'h3' && text(e) === 'first'));
  assert.ok(!view.elements().some(e => e.type === 'h3' && text(e) === 'second'));
  view.elements().find(e => e.type === 'button' && text(e) === 'Fiyat koşulu ekle').props.onClick(); view.render();
  assert.equal(view.elements().find(e => e.type === 'condition-builder').props.value.left.field, 'price');
  assert.equal(view.requests.length, 0);
  view.elements().find(e => e.type === 'button' && text(e) === 'Teknik koşul ekle').props.onClick(); view.render();
  assert.equal(view.elements().find(e => e.type === 'condition-builder').props.value.left.field, 'rsi');
  assert.equal(view.requests.length, 0);
});

test('pagination visits all mixed symbols without silent truncation or unbounded provider batches', () => {
  const symbols = [...Array.from({ length: 51 }, (_, i) => ({ symbol: `B${i}`, market_type: 'BIST' })), ...Array.from({ length: 69 }, (_, i) => ({ symbol: `C${i}USDT`, market_type: 'Kripto' }))];
  const pages = [0, 1, 2].map(page => listHelpers.serverWatchlistPage(symbols, page));
  assert.deepEqual(plain(pages.flatMap(page => page.rows)), symbols);
  assert.deepEqual(pages.map(page => page.rows.length), [50, 50, 20]);
  assert.ok(pages.every(page => page.bist.length <= 50 && page.crypto.length <= 50));
  assert.deepEqual(plain(pages[1].bist), ['B50.IS']);
  assert.equal(listHelpers.serverWatchlistPage(symbols, 999).page, 2);
  assert.equal(listHelpers.serverWatchlistPage([], -5).page, 0);
});

function serverPanelHarness({ allowed = true, listRows = [mixedList], quotes = {}, failed = false } = {}) {
  const states = [], queries = [], requests = [], streams = [], selections = [];
  let cursor = 0, tree;
  const hooks = { useRef(value) { return {current:value} }, useEffect() {}, useMemo(fn) { return fn(); }, useState(initial) { const index = cursor++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; } };
  const panel = load('../src/components/charts/server-watchlist-panel.tsx', {
    '@/lib/market-data-label': load('../src/lib/market-data-label.ts'),
    react: { ...React, ...hooks }, 'react/jsx-runtime': jsxRuntime, 'next/link': { default: 'a' },
    'lucide-react': new Proxy({}, {get: () => 'test-icon'}), './watchlist-editor': {WatchlistEditor:'editor'},
    '@tanstack/react-query': { useQueryClient() { return {} }, useQuery(options) { queries.push(options); return { data: { watchlists: listRows }, isLoading: false, refetch() {} }; } },
    '@/lib/api/advanced-alarms-api': { fetchServerWatchlists() { throw new Error('Unexpected automatic execution'); } },
    '@/lib/hooks/use-market-snapshot': { useMarketSnapshot(symbols) {
      queries.push({ enabled: symbols.length > 0, queryFn({ signal }) { requests.push({ symbols, signal }); } });
      return { data: quotes, isError: failed, dataUpdatedAt: Date.now(), refetch() {} };
    } },
    '@/lib/hooks/use-binance-ticker': { useBinanceTickerFeed(symbols, options) { streams.push({ symbols: plain(symbols), options }); return { prices: {}, receivedAtBySymbol: {}, status: 'connecting', reconnect() {} }; } },
    '@/lib/hooks/use-session': { useSession: () => allowed ? { user: { username: 'admin', is_admin: true }, expiresAt: 1000 } : null },
    '@/lib/server-watchlists': listHelpers, '@/lib/utils': { cn: (...values) => values.filter(Boolean).join(' ') },
  }, { URL, window: { location:{href:'https://example.test/chart'}, localStorage:{setItem(){}} } });
  function render() { cursor = 0; tree = panel.ServerWatchlistPanel({ catalogs: {bist:['THYAO','DMLKT'],crypto:['BTCUSDT']}, symbol: 'THYAO', market: 'BIST', onSelect: (...args) => selections.push(args) }); }
  render();
  return { render, queries, requests, streams, selections, elements: () => allElements(tree), text: () => text(tree) };
}

test('chart server panel queries only the visible page and links the selected server identity', async () => {
  const members = Array.from({ length: 61 }, (_, i) => ({ symbol: `B${i}`, market_type: 'BIST' }));
  const list = { ...mixedList, symbols: members };
  const view = serverPanelHarness({ listRows: [list] });
  let query = view.queries.at(-1);
  const signal = new AbortController().signal;
  await query.queryFn({ signal });
  assert.equal(view.requests[0].symbols.length, 50);
  assert.equal(view.requests[0].signal, signal);
  view.elements().find(e => e.type === 'button' && text(e) === 'Sonraki').props.onClick(); view.render();
  query = view.queries.at(-1); await query.queryFn({ signal });
  assert.equal(view.requests[1].symbols.length, 11);
  assert.equal(view.requests[1].symbols[0], 'B50.IS');
  assert.ok(!view.elements().some(e => e.type === 'a' && e.props.href === listHelpers.serverWatchlistHref(list.id)));
  view.elements().find(e => e.props.title === 'Liste işlemleri').props.onClick(); view.render();
  assert.ok(view.elements().some(e => e.type === 'a' && e.props.href === listHelpers.serverWatchlistHref(list.id)));
  view.elements().find(e => e.type === 'button' && e.props.title?.startsWith('B50 ·')).props.onClick();
  assert.deepEqual(view.selections, [['B50', 'BIST']]);
});

test('chart server panel hides private lists when logged out and preserves unknown values on refresh failure', () => {
  const anonymous = serverPanelHarness({ allowed: false });
  assert.ok(anonymous.queries.every(query => query.enabled === false));
  assert.ok(anonymous.streams.every(stream => stream.options.paused));
  assert.doesNotMatch(anonymous.text(), /Karma liste|THYAO|BTCUSDT/);
  const view = serverPanelHarness({ failed: true, quotes: { 'THYAO.IS': { value: 10, message: 'Son veri' } } });
  assert.match(view.text(), /Son kayıt · güncel olmayabilir/);
  assert.match(view.text(), /BTCUSDT/);
  assert.doesNotMatch(view.text(), /BTC\/USD|0%/);
});


test('universe snapshots merge and deduplicate both markets without overwriting existing entries or permitting overflow', () => {
  assert.deepEqual(plain(form.mergeWatchlistSnapshot('thyao.IS', 'BTCUSDT', 'BIST', ['THYAO', 'GARAN'])), { bist: 'THYAO, GARAN', crypto: 'BTCUSDT', count: 3 });
  assert.deepEqual(plain(form.mergeWatchlistSnapshot('THYAO', 'BTCUSDT', 'Kripto', ['BTCUSDT', 'ETHUSDT'])), { bist: 'THYAO', crypto: 'BTCUSDT, ETHUSDT', count: 3 });
  for (const snapshot of [[], [''], [null], ['invalid/asset'], Array.from({ length: 2001 }, (_, i) => `B${i}`)]) assert.throws(() => form.mergeWatchlistSnapshot('THYAO', 'BTCUSDT', 'BIST', snapshot));
  assert.throws(() => form.mergeWatchlistSnapshot('THYAO', 'BTCUSDT', 'BIST', Array.from({ length: 1999 }, (_, i) => `B${i}`)), /2.000/);
});

test('adding a fetched universe is explicit and draft-only; empty or failed responses preserve user text', async () => {
  const local = { id: 'old', name: 'Liste', rows: [{ kind: 'symbol', rawSymbol: 'THYAO', marketType: 'BIST' }, { kind: 'symbol', rawSymbol: 'BTCUSDT', marketType: 'Kripto' }] };
  const view = harness({ localLists: [local], searchParams: '?watchlist=old', symbolLoader: async name => ({ symbols: name === 'fetchBistSymbols' ? ['THYAO', 'GARAN'] : ['BTCUSDT', 'ETHUSDT'] }) });
  assert.equal(view.requests.length, 0);
  await view.elements().find(e => e.type === 'button' && text(e) === 'BIST kataloğunu ekle').props.onClick(); view.render();
  assert.equal(view.elements().find(e => e.type === 'alarm-symbol-picker' && e.props.market === 'BIST').props.value, 'THYAO, GARAN');
  await view.elements().find(e => e.type === 'button' && text(e) === 'Binance USDT çiftlerini ekle').props.onClick(); view.render();
  assert.ok(view.elements().some(e => e.type === 'alarm-symbol-picker' && e.props.market === 'Kripto' && e.props.value === 'BTCUSDT, ETHUSDT'));
  assert.deepEqual(view.requests.map(x => x.name), ['fetchBistSymbols', 'fetchCryptoSymbols']);
  assert.match(view.text(), /anlık bir liste kopyası/);
  for (const loader of [async () => ({ symbols: [] }), async () => { throw new Error('private provider message'); }]) {
    const failed = harness({ localLists: [local], searchParams: '?watchlist=old', symbolLoader: loader });
    await failed.elements().find(e => e.type === 'button' && text(e) === 'BIST kataloğunu ekle').props.onClick(); failed.render();
    assert.equal(failed.elements().find(e => e.type === 'alarm-symbol-picker' && e.props.market === 'BIST').props.value, 'THYAO');
    assert.match(failed.text(), /Mevcut girişler korundu/);
    assert.doesNotMatch(failed.text(), /private provider message/);
    assert.equal(failed.requests.length, 1);
  }
});


test('custom presets preserve watchlist, notification choice and complete settings on round trip', () => {
  const draft = { ...form.draftForWatchlist({id:'saved',name:'BIST + Kripto'}), name:'RSI oy', notify_telegram:true };
  const preset = form.withIndicatorPreset(draft, 'rsi_votes');
  assert.equal(preset.watchlist_id, 'saved');
  assert.equal(preset.notify_telegram, true);
  assert.equal(preset.trigger, 'intrabar');
  assert.equal(preset.mode, 'on_enter');
  preset.condition.left.inputs = {len1:21,tf1:'3D',en3:false,requiredBuyVotes:1,showTable:false};
  preset.timeframe='3D';
  const saved = form.writeFromAdvancedDraft(preset);
  const restored = form.draftFromAdvancedRule({...saved,id:'rule',revision:1});
  assert.deepEqual(plain(restored.condition), plain(saved.condition));
  restored.condition.left.inputs.len1=7;
  assert.equal(saved.condition.left.inputs.len1,21);
  assert.match(form.conditionLabel(saved.condition), /RSI N OY.*AL sinyali/);
  saved.condition.left.inputs.len1=NaN;
  assert.throws(()=>form.validateTree(saved.condition), /ayarları/);
});

test('native custom periods never confuse Pine months with minute aliases', () => {
  for(const value of ['1m','1M','3D','7D','2W','15S','120']) assert.equal(form.isCustomTimeframe(value),true);
  for(const value of ['0D','7S','500D','10000','1s']) assert.equal(form.isCustomTimeframe(value),false);
  assert.equal(form.withIndicatorPreset(form.emptyAdvancedDraft('technical'),'htf_rsi_score').trigger,'intrabar');
  assert.throws(()=>form.withIndicatorPreset(form.emptyAdvancedDraft('technical'),'untrusted'), /desteklenmiyor/);
});


test('live custom queue loss is visible instead of reporting uninterrupted processing', () => {
  const view = harness({ marketStatus: { custom_indicators: {
    update_mode: 'live_price_events', live_queue_pending: 12, live_queue_limit: 256,
    live_overflow_count: 2, live_processed: 50, last_live_lag_seconds: 0.03,
    blocked_rule_symbols: 4, refused_native_series: 1,
  } } });
  const card = view.elements().find(element => element.props['aria-label'] === 'Özel gösterge hesapları');
  assert.match(text(card), /Canlı fiyat kuyruğu: 12 \/ 256/);
  assert.match(text(card), /İşlenen canlı güncelleme: 50/);
  assert.match(text(card), /Akış taşması: 2/);
  assert.match(text(card), /Canlı kapasiteyi aşan hesap: 4/);
  assert.match(text(card), /Sağlayıcının reddettiği seri: 1/);
  assert.match(text(card), /canlı kapasiteye sığmadı/);
  assert.match(text(card), /diğer hesaplar izlenmeye devam eder/);
  assert.ok(allElements(card).some(element => element.props.role === 'alert' && /veri kaybı/.test(text(element))));
});


test('mixed source notice distinguishes ordinary technical operands on either side from live custom and price', () => {
  const custom = { field: 'custom', indicator: 'rsi_votes', output: 'buy_votes', inputs: {} };
  const pair = right => ({ op: 'gte', left: custom, right });
  assert.equal(form.hasMixedCustomTechnical(pair(1)), false);
  assert.equal(form.hasMixedCustomTechnical(pair({ field: 'price' })), false);
  assert.equal(form.hasMixedCustomTechnical(pair({ ...custom, indicator: 'smi_votes' })), false);
  assert.equal(form.hasMixedCustomTechnical(pair({ field: 'rsi' })), true);
  assert.equal(form.hasMixedCustomTechnical({ op: 'and', children: [pair(1), { op: 'gte', left: { field: 'close' }, right: 100 }] }), true);
});

test('compact list searches all members, opens the 632-symbol catalogue separately and keeps edits explicit', () => {
  const symbols = Array.from({length: 60}, (_,i) => ({symbol:'Z'+i,market_type:'BIST'}));
  const view = serverPanelHarness({listRows:[{...mixedList,symbols}]});
  const click = title => {view.elements().find(e => e.props.title === title).props.onClick();view.render()};
  click('Listede ara');
  view.elements().find(e => e.type === 'input').props.onChange({target:{value:'z59'}});view.render();
  assert.match(view.text(), /Z59/);
  assert.doesNotMatch(view.text(), /Z12/);
  click('Liste seç');
  view.elements().find(e => e.type === 'button' && text(e).includes('BIST Tüm')).props.onClick();view.render();
  assert.match(view.text(), /DMLKT/);
  assert.doesNotMatch(view.text(), /Z59/);
  click('Liste işlemleri');
  assert.ok(!view.elements().some(e => e.props.href === listHelpers.serverWatchlistHref(mixedList.id)));
  assert.equal(symbols.length,60);
});

test('watchlist amount and import guard against unknown prices, duplicate and malformed members', () => {
  assert.equal(listHelpers.absoluteChange(110,10),10);
  assert.equal(listHelpers.absoluteChange(90,-10),-10);
  assert.equal(listHelpers.absoluteChange(12,null),null);
  assert.equal(listHelpers.absoluteChange(0,-100),null);
  const file = symbols => JSON.stringify({name:'Test',version:1,revision:9,id:'private',symbols});
  const row = {market_type:'BIST', symbol:'DMLKT'};
  assert.deepEqual(plain(listHelpers.listFile(file([row]))),{name:'Test',symbols:[row]});
  for (const invalid of [[], [row,row], [{...row, market_type:'Kripto'}], [null]]) assert.throws(()=>listHelpers.listFile(file(invalid)));
});
