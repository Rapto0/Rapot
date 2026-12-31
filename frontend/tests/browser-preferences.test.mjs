import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient } from '@tanstack/react-query';
import ts from 'typescript';
import { hooks, nodes } from './view-harness.mjs';

function load(relativePath, imports = {}, globals = {}) {
  const compiled = ts.transpileModule(readFileSync(new URL(relativePath, import.meta.url), 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const context = vm.createContext({
    exports: {}, ...globals,
    require(specifier) {
      assert.ok(Object.hasOwn(imports, specifier), `Unexpected import: ${specifier}`);
      return imports[specifier];
    },
    console: { log() { assert.fail('No storage contents may be logged'); }, error() { assert.fail('No browser errors may be logged'); } },
    fetch() { assert.fail('Settings cleanup must never use the network'); },
  });
  vm.runInContext(compiled, context);
  return context.exports;
}

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const calls = [];
  return {
    data, calls,
    getItem(key) { calls.push(['get', key]); return data.get(key) ?? null; },
    setItem(key, value) { calls.push(['set', key]); data.set(key, value); },
    removeItem(key) { calls.push(['remove', key]); data.delete(key); },
    clear() { assert.fail('Other browser preferences must never be cleared'); },
    key() { assert.fail('Only the two known legacy keys may be inspected'); },
  };
}

test('drawing backup enforces ownership, supports symbol reset and rolls back partial restores', () => {
  const drawing = load('../src/lib/chart-drawings.ts');
  const backup = load('../src/lib/drawing-backup.ts', {
    './chart-drawings': drawing, './chart-route': load('../src/lib/chart-route.ts'),
  });
  const key = (symbol, owner) => drawing.drawingStorageKey('BIST', symbol, '1d', owner);
  const raw = drawing.serializeDrawings([{
    id: 'line', tool: 'trend', points: [{ time: 10, price: 1 }, { time: 20, price: 2 }],
    style: { color: '#ffffff', width: 2, dashed: false, fill: 0 }, text: '', locked: false, hidden: false,
  }]);
  const store = fakeStorage({ [key('DOAS', 'a')]: raw, [key('THYAO', 'a')]: raw, [key('DOAS', 'b')]: raw });
  store.key = i => [...store.data.keys()][i];
  store.length = store.data.size;
  const { entries } = backup.drawingInventory(store, 'a');
  assert.equal(entries.length, 2);
  const file = JSON.parse(JSON.stringify(backup.drawingBackup(entries, 'a')));
  assert.throws(() => backup.restorePlan(file, 'b'));
  const plan = backup.restorePlan(file, 'a');
  backup.applyDrawingPlan(store, [plan[0]], 'a', true);
  assert.equal(store.getItem(key('DOAS', 'a')), null);
  assert.equal(store.getItem(key('THYAO', 'a')), raw);
  assert.equal(store.getItem(key('DOAS', 'b')), raw);
  const save = store.setItem;
  store.setItem = (name, value) => { if (name === plan[1].key) throw Error('quota'); save(name, value); };
  assert.throws(() => backup.applyDrawingPlan(store, plan, 'a'));
  assert.equal(store.getItem(plan[0].key), null);
  store.setItem = save;
  backup.applyDrawingPlan(store, plan, 'a');
  assert.equal(store.getItem(plan[0].key), raw);
});

test('protected pages wait for the cookie session check while public pages render', () => {
  let path = '/alarms';
  let checked = false;
  let generation = 0;
  const { MainContent } = load('../src/components/layout/main-content.tsx', {
    'react/jsx-runtime': jsxRuntime,
    react: React,
    'next/navigation': { usePathname: () => path },
    '@/lib/hooks/use-session': { useSessionChecked: () => checked, useSessionGeneration: () => generation },
    '@/components/ui/toast': { ToastProvider: ({ children }) => children },
    '@/components/alarms/alarm-live-notifications': { AlarmLiveNotifications: () => null },
  });
  const render = () => renderToStaticMarkup(React.createElement(MainContent, null, 'ROUTE_CONTENT'));
  assert.match(render(), /Oturum kontrol ediliyor/);
  assert.doesNotMatch(render(), /ROUTE_CONTENT/);
  checked = true;
  assert.match(render(), /ROUTE_CONTENT/);
  assert.doesNotMatch(render(), /Oturum kontrol ediliyor/);
  checked = false;
  path = '/calendar';
  assert.match(render(), /ROUTE_CONTENT/);
  path = '/';
  assert.match(render(), /ROUTE_CONTENT/);
  const old = MainContent({ children: 'ROUTE_CONTENT' });
  generation++;
  const next = MainContent({ children: 'ROUTE_CONTENT' });
  assert.equal(next.type, 'main');
  assert.equal(next.key, old.key);
  assert.notEqual(next.props.children.key, old.props.children.key);
});

const { cleanupLegacyBrowserSettings } = load('../src/lib/browser-preferences.ts');
const rsiModel = load('../src/lib/rsi-tracker.ts', {}, { URLSearchParams });
const indicators = load('../src/lib/indicators.ts');
const terminalPreferences = load('../src/lib/terminal-preferences.ts', { './chart-route': load('../src/lib/chart-route.ts') });
const managedPreferences = load('../src/lib/managed-browser-preferences.ts', {
  './terminal-preferences': terminalPreferences,
  '@/lib/alarm-sound': { ALARM_SOUND_KEY: 'rapot.alarm-sound.v1' },
  '@/lib/rsi-tracker': rsiModel,
  '@/lib/indicators': indicators,
  '@/lib/watchlist-alarms': load('../src/lib/watchlist-alarms.ts', { '@/lib/indicators': indicators }),
});
const unsafeValues = {
  telegramChatId: 'private-chat', telegramToken: 'private-telegram',
  binanceApiKey: 'private-key', binanceSecretKey: 'private-secret',
  unexpected: { accessToken: 'private-extra' },
};
const safeValues = { rsiOversold: 30, rsiOverbought: 70, hunterMinScore: 10, scanInterval: 30, notifications: false };

test('both legacy formats retain only inert numeric/boolean values; secrets and unknown fields disappear', () => {
  const storage = fakeStorage({
    'rapot.settings.v1': JSON.stringify({ ...unsafeValues, ...safeValues }),
    'rapot-settings': JSON.stringify({ state: { ...unsafeValues, ...safeValues }, version: 0, extraToken: 'private-outer' }),
    'rapot-dashboard': 'unrelated-dashboard',
    'rapot.scanner.watchlists.v2': 'unrelated-watchlists',
  });
  assert.equal(cleanupLegacyBrowserSettings(storage).status, 'complete');
  assert.deepEqual(JSON.parse(storage.data.get('rapot.settings.v1')), safeValues);
  assert.deepEqual(JSON.parse(storage.data.get('rapot-settings')), { state: safeValues, version: 0 });
  assert.equal(storage.data.get('rapot-dashboard'), 'unrelated-dashboard');
  assert.equal(storage.data.get('rapot.scanner.watchlists.v2'), 'unrelated-watchlists');
  assert.ok([...storage.data.values()].every((value) => !value.includes('private-')));
  assert.ok(storage.calls.every(([, key]) => ['rapot.settings.v1', 'rapot-settings'].includes(key)));
  storage.calls.length = 0;
  cleanupLegacyBrowserSettings(storage);
  assert.ok(storage.calls.every(([operation]) => operation === 'get'), 'Cleanup must be idempotent');
});

test('malformed JSON, null, arrays, primitive values and empty archives remove only their known keys', () => {
  for (const raw of ['broken private-secret', 'null', '[]', '["private-secret"]', '12', '"private-secret"', '{}']) {
    const storage = fakeStorage({ 'rapot.settings.v1': raw, 'rapot-settings': raw, unrelated: 'keep' });
    assert.equal(cleanupLegacyBrowserSettings(storage).status, 'complete');
    assert.deepEqual([...storage.data], [['unrelated', 'keep']]);
  }
});

test('nested objects, numeric strings, infinity and extra fields never pass the allowlist', () => {
  const storage = fakeStorage({
    'rapot.settings.v1': '{"rsiOversold":{"secret":"private"},"rsiOverbought":"70","scanInterval":1e400,"notifications":"false","hunterMinScore":12,"__proto__":{"secret":"private"}}',
    'rapot-settings': '{"state":{"scanInterval":20,"notifications":true,"unknown":"private"},"version":"private"}',
  });
  cleanupLegacyBrowserSettings(storage);
  assert.deepEqual(JSON.parse(storage.data.get('rapot.settings.v1')), { hunterMinScore: 12 });
  assert.deepEqual(JSON.parse(storage.data.get('rapot-settings')), { state: { scanInterval: 20, notifications: true }, version: 0 });
});

test('storage failures are isolated per key and never expose exception messages or claim success', () => {
  for (const operation of ['getItem', 'setItem', 'removeItem']) {
    const storage = fakeStorage({
      'rapot.settings.v1': JSON.stringify(operation === 'removeItem' ? unsafeValues : { ...unsafeValues, ...safeValues }),
      'rapot-settings': JSON.stringify({ state: unsafeValues }),
    });
    const original = storage[operation];
    storage[operation] = (key, value) => {
      if (key === 'rapot.settings.v1') throw new Error('private-sensitive-browser-error');
      return original(key, value);
    };
    const result = cleanupLegacyBrowserSettings(storage);
    assert.equal(result.status, 'blocked');
    assert.deepEqual([...result.failedKeys], ['rapot.settings.v1']);
    assert.ok(!JSON.stringify(result).includes('private-'));
    assert.ok(!storage.data.has('rapot-settings'), 'Failure of one key must not leave the other unsanitized');
  }
  const blockedWindow = {};
  Object.defineProperty(blockedWindow, 'localStorage', { get() { throw new Error('private-getter-error'); } });
  const browserModule = load('../src/lib/browser-preferences.ts', {}, { window: blockedWindow });
  const result = browserModule.cleanupLegacyBrowserSettings();
  assert.equal(result.status, 'blocked');
  assert.equal(result.failedKeys.length, 2);
  assert.ok(!JSON.stringify(result).includes('private-'));
});

test('global Providers starts cleanup and clears old session data without replacing the shell', async () => {
  const storage = fakeStorage({ 'rapot.settings.v1': JSON.stringify(unsafeValues), 'rapot-settings': JSON.stringify({ state: unsafeValues }) });
  const browserModule = load('../src/lib/browser-preferences.ts', {}, { window: { localStorage: storage } });
  const effects = [];
  let hydrated = 0;
  let tickersReset = 0;
  let realtimeResets = 0;
  const state = hooks();
  const session = load('../src/lib/auth/session.ts', {}, { setTimeout, clearTimeout });
  const queryProvider = ({ children }) => children;
  const tickerContext = React.createContext(null);
  const events = new EventTarget();
  const provider = load('../src/components/providers.tsx', {
    'react/jsx-runtime': jsxRuntime,
    react: { ...state.react, useEffect: callback => effects.push(callback) },
    '@tanstack/react-query': { QueryClient, QueryClientProvider: queryProvider },
    '@/lib/auth/session': session, '@/lib/api/core': {},
    '@/lib/api/auth-api': { hydrateSession: async () => { hydrated++; return false; } },
    '@/lib/realtime/url': {}, '@/lib/browser-preferences': browserModule,
    '@/lib/binance-ticker-feed': { BinanceTickerFeed: class { reset() { tickersReset++; } } },
    '@/lib/hooks/use-binance-ticker': { BinanceTickerContext: tickerContext },
    '@/lib/realtime/store': { useRealtimeStore: { getState: () => ({ resetPrivateData: () => realtimeResets++ }) } },
  }, { window: events, document: { hidden: false } });
  const shell = React.createElement('header', null, 'shell');
  const before = provider.Providers({ children: shell });
  const dispose = effects[0]();
  const client = before.props.client;
  const bist = ['chart-candles', 'DOAS', 'BIST', '1d', 'admin', 123, 1000];
  const watch = ['private-market-snapshot', 'admin:123', ['DOAS.IS']];
  const legacy = [...watch, 'legacy'];
  const crypto = ['chart-candles', 'BTCUSDT', 'Kripto'];
  for (const key of [bist, watch, legacy, crypto]) client.setQueryData(key, 'prior-sample');
  events.dispatchEvent(new Event('rapot:bist-version'));
  for (const key of [bist, watch]) assert.equal(client.getQueryState(key).isInvalidated, true);
  for (const key of [legacy, crypto]) assert.equal(client.getQueryState(key).isInvalidated, false);
  assert.equal(storage.data.size, 0);
  assert.equal(hydrated, 1);
  client.setQueryData(['prior'], 'private');
  let aborted = false;
  const inflight = client.fetchQuery({ queryKey: ['running'], queryFn: ({ signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => { aborted = true; reject(signal.reason); }, { once: true });
  }) });
  const rejected = assert.rejects(inflight);
  let dataAtNotification;
  const unsubscribe = session.subscribeSession(() => { dataAtNotification = client.getQueryData(['prior']); });
  try {
    const user = { username: 'admin', is_admin: true, disabled: false };
    session.setSession({ user, expiresAt: Date.now() + 10_000 });
    await rejected;
    assert.equal(dataAtNotification, undefined);
    assert.equal(aborted, true);
    assert.equal(tickersReset, 1);
    assert.equal(realtimeResets, 1);
    state.reset();
    const after = provider.Providers({ children: shell });
    assert.equal(after.key, before.key);
    assert.equal(after.type, before.type);
    assert.equal(after.props.client, client);
    assert.equal(after.props.children.props.value, before.props.children.props.value);
    assert.equal(after.props.children.props.children, shell);
  } finally {
    unsubscribe();
    dispose();
    session.clearSession();
  }
});

function renderSettings(cleanupResult = null) {
  let stateIndex = 0;
  const page = load('../src/app/settings/page.tsx', {
    'react/jsx-runtime': jsxRuntime,
    react: {
      useEffect() {},
      useState(initial) {
        const idx = stateIndex++;
        if (idx === 0) return [cleanupResult, () => {}];
        return [typeof initial === 'function' ? initial() : initial, () => {}];
      },
    },
    'next/link': { default: ({ children, ...props }) => React.createElement('a', props, children) },
    '@/components/ui/action-dialog': { ActionDialog: () => null },
    '@/components/ui/button': { Button: ({ children, ...props }) => React.createElement('button', props, children) },
    '@/components/ui/page-shell': { PageShell: ({ children, title, description }) => React.createElement('main', null,
      React.createElement('h1', null, title), React.createElement('p', null, description), children) },
    '@/lib/browser-preferences': { cleanupLegacyBrowserSettings },
    '@/lib/alarm-sound': { ALARM_SOUND_KEY: 'rapot.alarm-sound.v1' },
    '@/components/alarms/alarm-sound-setting': { AlarmSoundSetting: () => null },
    '@/lib/hooks/use-session': { useSession: () => null },
    '@/lib/managed-browser-preferences': managedPreferences,
    '@/components/terminal-settings': { TerminalSettings: () => null },
    '@/lib/drawing-backup': {},
    '@/lib/terminal-preferences': terminalPreferences,
  });
  return renderToStaticMarkup(React.createElement(page.default));
}

test('settings page is honest about server-managed configuration and manages only real browser preferences', () => {
  const html = renderSettings({ status: 'complete', failedKeys: [] });
  assert.ok(html.includes('Sunucu izleme listeleri'));
  assert.ok(html.includes('sunucu yapılandırmasından gelir'));
  assert.ok(html.includes('href="/health#data-sources-heading"'));
  assert.ok(html.includes('Araştırma şablonlarını aç'));
  assert.ok(!html.includes('Veri bağlantılarını aç'));
  assert.ok(html.includes('href="/scanner"'));
  assert.ok(html.includes('Tercihleri dışa aktar (JSON)'));
  assert.ok(!/<input|role="switch"/.test(html), 'No fake toggle switches or credential inputs');
  assert.ok(!html.includes('Kaydet'));
  assert.ok(!html.includes('role="alert"'));
  const blocked = renderSettings({ status: 'blocked', failedKeys: ['rapot-settings'] });
  assert.ok(blocked.includes('role="alert"'));
  assert.ok(blocked.includes('temizliği tamamlanamadı'));
});

test('browser preference export reads only managed keys and projects stored data onto its active shape', async () => {
  const storage = fakeStorage({
    'rapot.alarm-sound.v1': 'true',
    'rapot.rsi-tracker.columns.v1': '["1D","private-random-value"]',
    'rapot.dashboard.watchlists.v1': '[{"id":"w","name":"Takip","notes":"Özel not","apiKey":"private-api","rows":[]}]',
    'rapot.dashboard.watchlist-alarms.v1': 'private-invalid',
    'rapot.settings.v1': '{"token":"private-credential"}',
  });
  const inventory = managedPreferences.inspectBrowserPreferences(storage);
  assert.equal(inventory.find(item => item.key === 'rapot.dashboard.indicators.v1').status, 'missing');
  assert.equal(inventory.find(item => item.key === 'rapot.alarm-sound.v1').status, 'stored');
  const result = await managedPreferences.exportBrowserPreferences(storage);
  assert.equal(result.skipped, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(result.preferences)), {
    'rapot.alarm-sound.v1': true,
    'rapot.rsi-tracker.columns.v1': ['1D'],
    'rapot.dashboard.watchlists.v1': [{ id: 'w', name: 'Takip', alarmsEnabled: false, notes: 'Özel not', rows: [] }],
  });
  assert.ok(storage.calls.every(([, key]) => key !== 'rapot.settings.v1'));
  const blocked = managedPreferences.inspectBrowserPreferences({ getItem() { throw new Error('blocked'); } });
  assert.ok(blocked.every(item => item.status === 'blocked'));
});

test('sound preference stays editable while browser audio activation is pending', () => {
  const state = hooks();
  let enabled = false;
  let writes = 0;
  const { AlarmSoundSetting } = load('../src/components/alarms/alarm-sound-setting.tsx', {
    'react/jsx-runtime': jsxRuntime,
    react: state.react,
    '@/components/ui/button': { Button: 'button' },
    '@/lib/alarm-sound': {
      alarmSoundEnabled: () => enabled,
      setAlarmSoundEnabled(value) { enabled = value; },
      armAlarmSound: () => new Promise(() => {}),
    },
  });
  function render() {
    state.reset();
    return nodes(AlarmSoundSetting({ onChange: () => writes++ })).find(node => node.type === 'button');
  }
  render().props.onClick();
  assert.equal(render().props['aria-pressed'], true);
  render().props.onClick();
  assert.equal(render().props['aria-pressed'], false);
  assert.equal(writes, 2);
});
