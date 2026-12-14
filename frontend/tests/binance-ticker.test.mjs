import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const compiled = ts.transpileModule(
  readFileSync(new URL('../src/lib/hooks/use-binance-ticker.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const shared = ts.transpileModule(
  readFileSync(new URL('../src/lib/binance-ticker-feed.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const plain = value => JSON.parse(JSON.stringify(value));
const quote = (s = 'BTCUSDT', c = '123.5') => ({ s, c, p: '0', P: '0', E: 1_000_000 });

function harness({ symbols = ['BTCUSDT'], options, online = true, failures = 0, compatibility = false } = {}) {
  let now = 1_000_000;
  let timerId = 0;
  let position = 0;
  let updates = 0;
  let props = { symbols, options };
  let effects = [];
  let slots = [];
  const timers = new Map();
  const sockets = [];
  const attempts = [];
  const listeners = new Map();
  const different = (a, b) => !a || a.length !== b.length || b.some((value, i) => !Object.is(value, a[i]));
  const memo = (factory, deps) => {
    const index = position++;
    if (!slots[index] || different(slots[index].deps, deps)) slots[index] = { value: factory(), deps };
    return slots[index].value;
  };
  const hooks = {
    createContext: () => ({}),
    useContext: () => feed,
    useMemo: memo,
    useSyncExternalStore(subscribe, getSnapshot) {
      hooks.useEffect(() => subscribe(() => updates++), [subscribe]);
      return getSnapshot();
    },
    useEffect(effect, deps) {
      const index = position++;
      if (!slots[index] || different(slots[index].deps, deps)) {
        const previous = slots[index];
        const slot = slots[index] = { deps, effect, cleanup: previous?.cleanup };
        effects.push(() => {
          previous?.cleanup?.();
          slot.cleanup = effect();
        });
      }
    },
  };
  class Clock extends Date { static now() { return now; } }
  class Socket {
    static CONNECTING = 0;
    static OPEN = 1;
    constructor(url) {
      attempts.push({ url, at: now });
      if (failures-- > 0) throw new Error('Synthetic socket constructor failure');
      this.url = url;
      this.readyState = 0;
      this.closeCount = 0;
      this.commands = [];
      sockets.push(this);
    }
    open() {
      this.readyState = 1; this.onopen?.({});
      assert.deepEqual(this.commands.pop(), { type: 'auth', token: 'test-ticket' });
      this.message({type:'authenticated'});
      const first = this.commands.pop();
      if (first) { assert.equal(first.action, 'subscribe_tickers'); this.initialSymbols = first.symbols; this.ack(first); }
    }
    message(value) {
      const q = value?.data ?? value;
      if (q && typeof q === 'object' && 's' in q) {
        value = {type:'ticker_delta',data:[{symbol:q.s,price:q.c,priceChangePercent:q.P,priceChange:q.p,
          timestamp: Number.isSafeInteger(q.E) && q.E > 0 && q.E < 8.64e15 ? new Date(q.E).toISOString() : null}]};
      }
      this.onmessage?.({ data: typeof value === 'string' ? value : JSON.stringify(value) });
    }
    error() { this.onerror?.({}); }
    close(code = 1000) { this.readyState = 3; this.closeCount++; this.onclose?.({ code }); }
    send(raw) { this.commands.push(JSON.parse(raw)); }
    ack(command = this.commands.at(-1)) { this.message({ id: command.id, result: null }); }
  }
  const window = {
    navigator: { onLine: online },
    setTimeout(callback, delay) {
      const id = ++timerId;
      timers.set(id, { callback, at: now + delay, delay });
      return id;
    },
    clearTimeout: id => timers.delete(id),
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
    },
    removeEventListener: (name, callback) => listeners.get(name)?.delete(callback),
  };
  const context = vm.createContext({
    exports: {}, window, WebSocket: Socket, Date: Clock,
    fetch: () => assert.fail('Ticker tests must never use the network'),
    require(name) {
      if (name === 'react') return hooks;
      assert.equal(name, '@/lib/binance-ticker-feed');
      return transport;
    },
  });
  vm.runInContext(shared, context);
  const transport = context.exports;
  let feed = new transport.BinanceTickerFeed(() => 'wss://rapot.test/api/realtime/ws/ticker', () => 'test-ticket');
  context.exports = {};
  vm.runInContext(compiled, context);
  const hook = context.exports[compatibility ? 'useBinanceTicker' : 'useBinanceTickerFeed'];
  const renderWithSlots = (views, values, commit) => {
    slots = views;
    position = 0;
    const result = hook(values.symbols, values.options);
    if (!commit || !effects.length) return result;
    const scheduled = effects;
    effects = [];
    scheduled.forEach(effect => effect());
    return renderWithSlots(views, values, false);
  };
  const main = [];
  const render = (nextProps = props, commit = true) => {
    props = nextProps;
    return renderWithSlots(main, props, commit);
  };
  const h = {
    render, read: () => render(), sockets, attempts, timers, listeners,
    watchKline: (target, receive) => feed.watchKline(target, receive),
    watchAlarms: (receive, ready) => feed.watchAlarms(receive, ready),
    latest: () => sockets.at(-1),
    get now() { return now; },
    get updates() { return updates; },
    advance(ms) {
      const target = now + ms;
      let guard = 0;
      for (;;) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > target) break;
        assert.ok(guard++ < 1000, 'Timer activity must be bounded');
        now = next[1].at;
        timers.delete(next[0]);
        next[1].callback();
      }
      now = target;
    },
    connectivity(available) {
      window.navigator.onLine = available;
      for (const callback of listeners.get(available ? 'online' : 'offline') ?? []) callback();
    },
    attach(values) {
      const views = [];
      const read = () => renderWithSlots(views, values, true);
      read();
      return { read, release: () => views.forEach(slot => slot.cleanup?.()) };
    },
    unmount() { main.forEach(slot => slot.cleanup?.()); feed.reset(); },
    newSession() {
      this.unmount();
      feed = new transport.BinanceTickerFeed(() => 'wss://rapot.test/api/realtime/ws/ticker', () => 'test-ticket');
      return render();
    },
    replayEffects() {
      main.forEach(slot => slot.cleanup?.());
      feed.reset();
      main.forEach(slot => { if (slot.effect) slot.cleanup = slot.effect(); });
    },
  };
  h.render();
  return h;
}

test('normalizes, deduplicates and sorts subscriptions without reconnecting on array identity changes', () => {
  const h = harness({ symbols: ['ethusdt', ' BTCUSDT ', 'ETHUSDT', '', 'bad/symbol'] });
  assert.equal(h.read().status, 'connecting');
  assert.equal(h.latest().url, 'wss://rapot.test/api/realtime/ws/ticker');
  h.latest().open();
  assert.equal(h.read().status, 'connected');
  h.render({ symbols: ['BTCUSDT', 'ethusdt'] });
  assert.equal(h.sockets.length, 1);
  assert.equal(h.latest().closeCount, 0);
  assert.equal(h.timers.size, 0, 'Opening watchdog is cleared after open');
});

test('chart changes and releases a single kline subscription alongside the existing ticker subscription', () => {
  const h = harness();
  const socket = h.latest();
  socket.open();
  const updates = [];
  const target = { symbol: 'BTCUSDT', interval: '1d' };
  const quoteEvent = (overrides = {}) => ({ type: 'kline', data: {
    ...target, time: 900_000, open: 10, high: 12, low: 9, close: 11, volume: 4, isClosed: false, ...overrides,
  } });
  const release = h.watchKline(target, row => updates.push(row));
  h.advance(400);
  assert.deepEqual(socket.commands.at(-1), { id: 2, action: 'subscribe_kline', ...target });
  socket.ack();
  socket.message(quoteEvent({ interval: '1h' }));
  socket.message(quoteEvent({ high: 8 }));
  socket.message(quoteEvent());
  assert.equal(updates.length, 1);
  assert.equal(updates[0].close, 11);
  release();
  const releaseOther = h.watchKline({ symbol: 'ETHUSDT', interval: '1M' }, row => updates.push(row));
  socket.message(quoteEvent());
  h.advance(400);
  assert.deepEqual(socket.commands.at(-1), { id: 3, action: 'subscribe_kline', symbol: 'ETHUSDT', interval: '1M' });
  socket.ack();
  socket.message(quoteEvent({ symbol: 'ETHUSDT', interval: '1M', close: 12 }));
  assert.equal(updates.length, 2);
  releaseOther();
  h.advance(400);
  assert.deepEqual(socket.commands.at(-1), { id: 4, action: 'subscribe_kline', symbol: null });
  socket.ack();
  socket.message(quote());
  h.advance(250);
  assert.equal(h.read().prices.BTCUSDT.price, 123.5);
  assert.equal(h.sockets.length, 1);
  h.unmount();
});

test('alarm notices share the ticker socket and are accepted only for an active alarm observer', () => {
  const h = harness();
  const socket = h.latest();
  socket.open();
  const updates = [];
  const ready = [];
  const data = { id: 7, engine: 'advanced', symbol: 'BTCUSDT', market: 'Kripto', rule_name: 'Örnek alarm', timeframe: '1h' };
  const frame = { type: 'alarm_triggered', data };
  socket.message(frame);
  const release = h.watchAlarms(notice => updates.push(plain(notice)), () => ready.push(true));
  h.advance(400);
  assert.deepEqual(socket.commands.at(-1), { id: 2, action: 'subscribe_alarms' });
  socket.ack();
  socket.message({ ...frame, data: { ...data, market: 'invalid' } });
  socket.message({ ...frame, data: { ...data, refresh_history: true } });
  assert.deepEqual(ready, [true]);
  assert.deepEqual(updates, [{ id: 7, symbol: 'BTCUSDT', market: 'Kripto', rule_name: 'Örnek alarm', timeframe: '1h', refresh_history: true }]);
  release();
  socket.message(frame);
  assert.equal(updates.length, 1);
  assert.equal(h.sockets.length, 1);
  h.unmount();
});

test('a kline capacity denial postpones the chart command without dropping ticker updates', () => {
  const h = harness();
  const socket = h.latest();
  socket.open();
  h.watchKline({ symbol: 'BTCUSDT', interval: '1d' }, () => {});
  h.advance(400);
  const chart = socket.commands.at(-1);
  socket.message({ id: chart.id, error: 'kline_capacity' });
  socket.message(quote());
  h.advance(250);
  assert.equal(h.read().prices.BTCUSDT.price, 123.5);
  h.render({ symbols: ['ETHUSDT'] });
  h.advance(150);
  const tickers = socket.commands.at(-1);
  assert.equal(tickers.action, 'subscribe_tickers');
  assert.deepEqual(tickers.symbols, ['ETHUSDT']);
  socket.ack();
  h.advance(29_600);
  assert.deepEqual(socket.commands.at(-1), { id: 4, action: 'subscribe_kline', symbol: 'BTCUSDT', interval: '1d' });
  assert.equal(h.sockets.length, 1);
  h.unmount();
});

test('single and combined packets keep price/change/priceChange and record browser receipt time before flush', () => {
  const h = harness({ symbols: ['BTCUSDT', 'ETHUSDT'] });
  h.latest().open();
  h.latest().message(quote());
  h.advance(80);
  h.latest().message({ stream: 'ethusdt@ticker', data: { ...quote('ETHUSDT', '2000'), P: '-2.5', p: '-50' } });
  assert.deepEqual(plain(h.read().prices), {});
  assert.equal(h.timers.size, 1);
  h.advance(170);
  assert.deepEqual(plain(h.read().prices), {
    BTCUSDT: { price: 123.5, change: 0, priceChange: 0 },
    ETHUSDT: { price: 2000, change: -2.5, priceChange: -50 },
  });
  assert.deepEqual(plain(h.read().receivedAtBySymbol), { BTCUSDT: 1_000_000, ETHUSDT: 1_000_080 });
});

test('identical prices refresh receipt timestamps and bursts retain the latest valid receipt', () => {
  const h = harness();
  h.latest().open();
  h.latest().message(quote());
  h.advance(250);
  const initial = plain(h.read());
  h.latest().message(quote());
  h.advance(50);
  h.latest().message(quote());
  h.advance(200);
  assert.deepEqual(plain(h.read().prices), initial.prices);
  assert.equal(h.read().receivedAtBySymbol.BTCUSDT, 1_000_300);
});

test('scanner publishes the initial price promptly and batches subsequent ticks for two minutes', () => {
  const h = harness({ options: { firstFlushMs: 800, flushIntervalMs: 120_000 } });
  h.latest().open();
  h.latest().message(quote());
  h.advance(800);
  assert.equal(h.read().prices.BTCUSDT.price, 123.5);
  h.latest().message(quote('BTCUSDT', '130'));
  h.advance(119_999);
  assert.equal(h.read().prices.BTCUSDT.price, 123.5);
  h.advance(1);
  assert.equal(h.read().prices.BTCUSDT.price, 130);
  h.latest().message(quote('BTCUSDT', '140'));
  h.read().flush();
  assert.equal(h.read().prices.BTCUSDT.price, 140);
  assert.equal(h.sockets.length, 1);
  assert.equal(h.timers.size, 0);
});

test('malformed, unrequested and nonfinite packets cannot replace a valid price or receipt timestamp', () => {
  const h = harness();
  h.latest().open();
  h.latest().message(quote());
  h.advance(250);
  const before = plain(h.read());
  const malformed = ['{', 'null', '[]', 'true', '4', '{}', '{"data":null}', '{"data":[]}',
    quote('ETHUSDT'), { ...quote(), s: 1 }, { ...quote(), s: ' BTCUSDT ' }];
  for (const value of malformed) h.latest().message(value);
  for (const field of ['c']) {
    for (const value of ['', ' ', 'NaN', 'Infinity', '-Infinity', '1garbage', '0x10', null,
      undefined, [], {}, true, false, NaN, Infinity, -Infinity]) {
      h.latest().message({ ...quote(), [field]: value });
    }
  }
  h.latest().onmessage({ data: { ...quote(), c: 500 } });
  for (const c of ['0', '-1', 0, -1]) h.latest().message({ ...quote(), c });
  assert.equal(h.timers.size, 0, 'Rejected messages must not even schedule a flush');
  h.advance(5000);
  assert.deepEqual(plain(h.read()), before);
});

test('finite decimal/exponent strings and numeric zero changes are valid', () => {
  const h = harness();
  h.latest().open();
  h.latest().message({ ...quote('btcusdt', '1.25e2'), P: 0, p: '-.5' });
  h.advance(250);
  assert.deepEqual(plain(h.read().prices.BTCUSDT), { price: 125, change: 0, priceChange: -0.5 });
});

test('missing or invalid daily changes keep the latest valid price without reusing a previous change', () => {
  const h = harness();
  h.latest().open();
  h.latest().message({ ...quote(), P: '3', p: '4' });
  h.advance(250);
  for (const value of [null, undefined, '', ' ', 'NaN', 'Infinity', '1garbage', {}, true]) {
    h.latest().message({ s: 'BTCUSDT', c: '130', P: value, p: value });
    h.advance(250);
    assert.deepEqual(plain(h.read().prices.BTCUSDT), { price: 130, change: null, priceChange: null });
    assert.ok(h.read().receivedAtBySymbol.BTCUSDT > 1_000_000);
  }
  h.latest().message({ s: 'BTCUSDT', c: '131', P: '0', p: '0' });
  h.advance(250);
  assert.deepEqual(plain(h.read().prices.BTCUSDT), { price: 131, change: 0, priceChange: 0 });
});

test('normal remote closes retry; socket error plus queued close owns only one retry', () => {
  for (const code of [1000, 1001, 1006]) {
    const h = harness();
    h.latest().open();
    h.latest().close(code);
    assert.equal(h.read().status, 'reconnecting');
    assert.equal(h.timers.size, 1);
    h.advance(1000);
    assert.equal(h.sockets.length, 2);
    const current = h.latest();
    current.open();
    const oldClose = current.onclose;
    current.error();
    oldClose({ code });
    assert.equal(h.timers.size, 1);
    assert.equal(current.closeCount, 1);
    h.advance(1000);
    assert.equal(h.sockets.length, 3);
    h.unmount();
  }
});

test('constructor exceptions retry with bounded 1/2/4/8/10 second backoff, reset after open', () => {
  const h = harness({ failures: 6 });
  assert.equal(h.read().status, 'reconnecting');
  for (const delay of [1000, 2000, 4000, 8000, 10000, 10000]) {
    const attempts = h.attempts.length;
    assert.equal(h.timers.size, 1);
    h.advance(delay - 1);
    assert.equal(h.attempts.length, attempts);
    h.advance(1);
    assert.equal(h.attempts.length, attempts + 1);
  }
  h.latest().open();
  h.latest().close();
  assert.equal([...h.timers.values()][0].delay, 1000);
});

test('opening watchdog retires a silent connecting socket after 20 seconds and cannot retire its successor', () => {
  const h = harness();
  const oldSocket = h.latest();
  const watchdog = [...h.timers.values()][0].callback;
  h.advance(19999);
  assert.equal(oldSocket.closeCount, 0);
  h.advance(1);
  assert.equal(oldSocket.closeCount, 1);
  assert.equal(h.read().status, 'reconnecting');
  h.advance(1000);
  h.latest().open();
  watchdog();
  assert.equal(h.read().status, 'connected');
  assert.equal(h.latest().closeCount, 0);
  assert.equal(h.timers.size, 0);
});

test('an opening watchdog already queued before open cannot close the now-connected socket', () => {
  const h = harness();
  const watchdog = [...h.timers.values()][0].callback;
  h.latest().open();
  watchdog();
  assert.equal(h.read().status, 'connected');
  assert.equal(h.latest().closeCount, 0);
  assert.equal(h.timers.size, 0);
});

test('manual reconnect closes the current socket and discards its pending flush and every late event', () => {
  const h = harness();
  const old = h.latest();
  old.open();
  old.message(quote());
  const lateFlush = [...h.timers.values()][0].callback;
  const lateEvents = [old.onopen, old.onmessage, old.onerror, old.onclose];
  const reconnect = h.read().reconnect;
  reconnect();
  assert.equal(h.read().reconnect, reconnect, 'Public reconnect callback stays stable');
  assert.equal(old.closeCount, 1);
  assert.equal(h.sockets.length, 2);
  assert.equal(h.read().status, 'reconnecting');
  const writes = h.updates;
  lateEvents.forEach(callback => callback({ data: JSON.stringify(quote()), code: 1000 }));
  lateFlush();
  assert.equal(h.updates, writes);
  h.latest().open();
  h.advance(1000);
  assert.deepEqual(plain(h.read().prices), {});
  assert.equal(h.sockets.length, 2);
});

test('manual reconnect cancels pending retry, including a saved callback already queued by the browser', () => {
  const h = harness();
  h.latest().close();
  const lateRetry = [...h.timers.values()][0].callback;
  h.read().reconnect();
  h.latest().open();
  lateRetry();
  h.advance(30000);
  assert.equal(h.sockets.length, 2);
  assert.equal(h.timers.size, 0);
  assert.equal(h.read().status, 'connected');
});

test('symbol changes hide removed prices immediately and update the open socket in paced batches', () => {
  const h = harness();
  h.latest().open();
  h.latest().message(quote());
  h.advance(250);
  const old = h.latest();
  old.message(quote('BTCUSDT', '400'));
  const lateMessage = old.onmessage;
  const lateFlush = [...h.timers.values()][0].callback;
  const firstRender = h.render({ symbols: ['ETHUSDT'] }, false);
  assert.deepEqual(plain(firstRender.prices), {});
  assert.deepEqual(plain(firstRender.receivedAtBySymbol), {});
  assert.equal(firstRender.status, 'connected');
  h.read();
  assert.equal(old.closeCount, 0);
  assert.equal(h.sockets.length, 1);
  lateMessage({ data: JSON.stringify(quote()) });
  lateFlush();
  h.advance(150);
  assert.equal(old.commands.length, 1);
  assert.deepEqual(old.commands[0].symbols, ['ETHUSDT']);
  assert.equal(old.commands[0].action, 'subscribe_tickers');
  old.ack();
  h.latest().message(quote('BTCUSDT'));
  h.latest().message(quote('ETHUSDT', '600'));
  h.advance(250);
  assert.deepEqual(Object.keys(h.read().prices), ['ETHUSDT']);
  assert.deepEqual(Object.keys(h.read().receivedAtBySymbol), ['ETHUSDT']);
  assert.equal(h.read().prices.ETHUSDT.price, 600);
});

test('paused compatibility hook retains the exact quote shape, honors 320ms batching and cancels stale events', () => {
  const h = harness({ compatibility: true, options: { flushIntervalMs: 320 } });
  const old = h.latest();
  old.open();
  old.message(quote());
  h.advance(319);
  assert.deepEqual(plain(h.read()), {});
  h.advance(1);
  assert.deepEqual(plain(h.read()), { BTCUSDT: { price: 123.5, change: 0, priceChange: 0 } });
  old.message(quote('BTCUSDT', '800'));
  const lateFlush = [...h.timers.values()][0].callback;
  const lateEvents = [old.onmessage, old.onclose];
  h.render({ symbols: ['BTCUSDT'], options: { paused: true, flushIntervalMs: 320 } });
  assert.deepEqual(plain(h.read()), {});
  const writes = h.updates;
  lateEvents.forEach(callback => callback({ data: JSON.stringify(quote()), code: 1000 }));
  lateFlush();
  h.advance(60000);
  assert.equal(h.updates, writes);
  assert.equal(h.timers.size, 0);
  assert.equal(h.sockets.length, 1);
  assert.equal(old.closeCount, 1);
  h.render({ symbols: ['BTCUSDT'], options: { paused: false, flushIntervalMs: 320 } });
  assert.equal(h.sockets.length, 2);
});

test('paused and empty subscriptions never open sockets; reconnect is inert until enabled', () => {
  const h = harness({ options: { paused: true } });
  assert.equal(h.read().status, 'paused');
  h.read().reconnect();
  assert.equal(h.attempts.length, 0);
  h.render({ symbols: [], options: {} });
  assert.equal(h.read().status, 'offline');
  h.read().reconnect();
  h.advance(60000);
  assert.equal(h.attempts.length, 0);
  assert.deepEqual(plain(h.read().prices), {});
});

test('offline state suppresses retries, closes sockets and resumes once on a browser online event', () => {
  const h = harness({ online: false });
  assert.equal(h.read().status, 'offline');
  assert.equal(h.attempts.length, 0);
  h.read().reconnect();
  assert.equal(h.timers.size, 0);
  h.connectivity(true);
  h.connectivity(true);
  assert.equal(h.sockets.length, 1);
  h.latest().open();
  const old = h.latest();
  old.message(quote());
  h.connectivity(false);
  assert.equal(old.closeCount, 1);
  assert.equal(h.read().status, 'offline');
  assert.equal(h.timers.size, 0);
  h.advance(60000);
  assert.equal(h.sockets.length, 1);
  h.connectivity(true);
  assert.equal(h.sockets.length, 2);
});

test('unmount removes listeners and cancels timers; saved socket, timer and reconnect callbacks stay inert', () => {
  for (const state of ['opening', 'pending', 'retrying']) {
    const h = harness();
    const old = h.latest();
    const callbacks = [old.onopen, old.onmessage, old.onerror, old.onclose];
    if (state === 'pending') { old.open(); old.message(quote()); }
    if (state === 'retrying') old.close();
    const scheduled = [...h.timers.values()].map(timer => timer.callback);
    const reconnect = h.read().reconnect;
    h.unmount();
    const writes = h.updates;
    assert.equal(h.timers.size, 0);
    assert.ok([...h.listeners.values()].every(set => set.size === 0));
    callbacks.forEach(callback => callback({ data: JSON.stringify(quote()), code: 1000 }));
    scheduled.forEach(callback => callback());
    reconnect();
    h.advance(60000);
    assert.equal(h.updates, writes);
    assert.equal(h.attempts.length, 1);
  }
});

test('Strict Mode effect cleanup/setup keeps one active socket and rejects callbacks from the first setup', () => {
  const h = harness();
  const old = h.latest();
  const lateOpen = old.onopen;
  const lateClose = old.onclose;
  h.replayEffects();
  assert.equal(old.closeCount, 1);
  assert.equal(h.sockets.length, 2);
  assert.equal(h.timers.size, 1);
  h.latest().open();
  lateOpen({});
  lateClose({ code: 1006 });
  assert.equal(h.read().status, 'connected');
  assert.equal(h.timers.size, 0);
});

test('invalid flush intervals remain bounded; the lower bound is 100ms', () => {
  for (const [flushIntervalMs, expected] of [[-20, 100], [NaN, 250], [Infinity, 250]]) {
    const h = harness({ options: { flushIntervalMs } });
    h.latest().open();
    h.latest().message(quote());
    assert.equal([...h.timers.values()][0].delay, expected);
    h.advance(expected);
    assert.equal(h.read().prices.BTCUSDT.price, 123.5);
    h.unmount();
  }
});

test('two consumers share prices and one socket while keeping their own display intervals', () => {
  const h = harness();
  const socket = h.latest();
  socket.open();
  socket.message({ ...quote(), E: 1_000_000 });
  h.advance(250);
  const panel = h.attach({ symbols: ['BTCUSDT', 'ETHUSDT'], options: { flushIntervalMs: 120_000, firstFlushMs: 800 } });
  assert.equal(h.sockets.length, 1);
  assert.equal(panel.read().prices.BTCUSDT.price, 123.5);
  assert.equal(panel.read().receivedAtBySymbol.BTCUSDT, 1_000_000);
  assert.equal(panel.read().sourceTimeBySymbol.BTCUSDT, 1_000_000);
  assert.equal(panel.read().liveBySymbol.BTCUSDT, true);
  h.advance(150);
  assert.deepEqual(socket.commands.at(-1).symbols, ['BTCUSDT', 'ETHUSDT']);
  socket.ack();
  socket.message({ ...quote('BTCUSDT', '99'), E: 999_999 });
  h.advance(250);
  assert.equal(h.read().prices.BTCUSDT.price, 123.5);
  socket.message({ ...quote('BTCUSDT', '125'), E: 1_000_500 });
  socket.message(quote('ETHUSDT', '2000'));
  h.advance(250);
  assert.equal(h.read().prices.BTCUSDT.price, 125);
  assert.equal(panel.read().prices.BTCUSDT.price, 123.5);
  h.advance(550);
  assert.equal(panel.read().prices.ETHUSDT.price, 2000);
  panel.release();
  assert.equal(h.sockets.length, 1);
  assert.deepEqual(socket.commands.at(-1).symbols, ['BTCUSDT']);
  assert.equal(socket.commands.at(-1).action, 'subscribe_tickers');
});

test('reconnection marks carried prices as stored, then recovers promptly; a new session has no prices', () => {
  const h = harness({ options: { flushIntervalMs: 120_000, firstFlushMs: 800 } });
  const socket = h.latest();
  socket.open();
  socket.message(quote());
  h.advance(800);
  socket.close();
  assert.equal(h.read().prices.BTCUSDT.price, 123.5);
  assert.equal(h.read().liveBySymbol.BTCUSDT, undefined);
  h.advance(1000);
  h.latest().open();
  assert.equal(h.read().liveBySymbol.BTCUSDT, undefined);
  h.latest().message(quote('BTCUSDT', '140'));
  h.advance(800);
  assert.equal(h.read().liveBySymbol.BTCUSDT, true);
  assert.equal(h.read().prices.BTCUSDT.price, 140);
  assert.deepEqual(plain(h.newSession().prices), {});
  assert.equal(h.sockets.length, 3);
});

test('an unacknowledged membership update reconnects and restores the current union', () => {
  const h = harness();
  const socket = h.latest();
  socket.open();
  const panel = h.attach({ symbols: ['ETHUSDT'] });
  h.advance(400);
  const pending = socket.commands.at(-1);
  socket.message({ id: pending.id + 1, result: null });
  h.advance(7999);
  assert.equal(h.sockets.length, 1);
  h.advance(1);
  assert.equal(panel.read().status, 'reconnecting');
  h.advance(2000);
  assert.equal(h.sockets.length, 2);
  assert.equal(h.latest().url, 'wss://rapot.test/api/realtime/ws/ticker');
  h.latest().open();
  h.latest().message(quote('ETHUSDT', '124'));
  h.advance(250);
  assert.equal(panel.read().prices.ETHUSDT.price, 124);
});

test('short navigation reuses the connection and long idle stops it without carrying expired prices', () => {
  const h = harness();
  const socket = h.latest();
  socket.open();
  socket.message(quote());
  h.advance(250);
  h.render({ symbols: [] });
  h.advance(500);
  h.render({ symbols: ['BTCUSDT'] });
  assert.equal(h.sockets.length, 1);
  assert.equal(h.read().prices.BTCUSDT.price, 123.5);
  h.render({ symbols: [] });
  h.advance(1500);
  assert.equal(socket.closeCount, 1);
  h.advance(120_000);
  h.render({ symbols: ['BTCUSDT'] });
  assert.deepEqual(plain(h.read().prices), {});
  assert.equal(h.sockets.length, 2);
});
