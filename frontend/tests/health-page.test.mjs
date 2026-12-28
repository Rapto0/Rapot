import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { hooks, load, nodes, primitives, text } from './view-harness.mjs';


function health(allowed, response = {}) {
  const queries = [], requests = [];
  const page = load('../src/app/health/page.tsx', { ...primitives,
    react: React,
    '@/lib/hooks/use-session': { useSession: () => allowed ? { user: { username: 'admin', is_admin: true }, expiresAt: 123 } : null },
    '@tanstack/react-query': { useQuery: options => {
      queries.push(options);
      if (options.queryKey[0] === "ops-telemetry") return { data: { ram_available_mb: 123, providers: [{name: "Binance", latency_ms: 42, status:"Açık", quota:"3/10"}] } };
      return { data: { entries: [], nextCursor: null }, ...response };
    } },
    '@/lib/api/client': { fetchLogPage: options => requests.push(options) },
    '@/lib/hooks/use-health': { useApiHealth: () => ({ apiState: 'unknown', label: 'Bilinmiyor' }), useAlarmRuntimeHealth: () => ({ label: 'Doğrulanamadı', lastCycle: null, telegramConfigured: null }) },
    '@/components/ui/kpi-ribbon': { KpiRibbon: () => null },
    '@/components/dashboard/bist-session-status': { BistSessionStatus: () => 'Seans kapalı' },
    '@/components/ui/input': { Input: 'input' },
  });
  return { html: renderToStaticMarkup(React.createElement(page.default)), queries, requests };
}

test('health exposes data availability and user alarm runtime without any scan query or history', async () => {
  const h = health(true);
  assert.match(h.html, /gecikmeli grafik ve son kapanışlar/);
  assert.match(h.html, /Binance/);
  assert.match(h.html, /42 ms/);
  assert.match(h.html, /123 MB/);
  assert.match(h.html, /3\/10/);
  assert.equal(h.queries.length, 2);
  assert.equal(h.queries[0].queryKey[0], "ops-telemetry");
  assert.match(h.html, /Sunucu alarm motoru/); assert.match(h.html, /Telegram yalnız kendi alarmınızda/);
  assert.doesNotMatch(h.html, /Tarama geçmişi|Tarama arşivi|COMBO|HUNTER|Sinyal/);
  const signal = new AbortController().signal;
  await h.queries[1].queryFn({ signal });
  assert.equal(h.requests[0].limit, 120);
  assert.equal(h.requests[0].signal, signal);
  assert.ok(h.queries.every(q => q.refetchIntervalInBackground === false));
});

test('anonymous health hides previously cached private log rows and disables queries', () => {
  const h = health(false, { data: { entries: [{ id: 1, message: 'PRIVATE_SENTINEL', timestamp: 'now', level: 'INFO' }], nextCursor: '1.1.1' } });
  assert.ok(h.queries.every(q => q.enabled === false));
  assert.doesNotMatch(h.html, /PRIVATE_SENTINEL/); assert.match(h.html, /Giriş yap/);
  assert.deepEqual(h.requests, []);
});

test('health presents older log navigation even when the current window has no matching rows', () => {
  const h = health(true, { data: { entries: [], nextCursor: '1.1.1' } });
  assert.match(h.html, /Bu sayfada log bulunamadı/);
  assert.match(h.html, /Daha eski kayıtlar/);
});

test('health retains the last log page on a refresh failure and preserves the server date', () => {
  const h = health(true, { isError: true, data: { entries: [{ message: 'Önceki kayıt', timestamp: '2026-12-12 23:45:00', level: 'ERROR' }], nextCursor: '1.1.1' } });
  assert.match(h.html, /Loglar yenilenemedi/);
  assert.match(h.html, /2026-12-12 23:45:00/);
  assert.match(h.html, /Önceki kayıt/);
  assert.match(h.html, /Zamanlar sunucu kayıt saatinde/);
});

test('health sends level and older cursor to the API and resets the cursor after a filter or session change', async () => {
  const hook = hooks();
  const requests = [];
  const signal = new AbortController().signal;
  let query;
  let username = 'admin';
  const page = load('../src/app/health/page.tsx', { ...primitives,
    react: hook.react,
    '@/lib/hooks/use-session': { useSession: () => ({ user: { username, is_admin: true }, expiresAt: 123 }) },
    '@tanstack/react-query': { useQuery: options => {
      query = options;
      return { data: { entries: [], nextCursor: '1.2.50' } };
    } },
    '@/lib/api/client': { fetchLogPage: options => requests.push(options) },
    '@/lib/hooks/use-health': { useApiHealth: () => ({}), useAlarmRuntimeHealth: () => ({ lastCycle: null }) },
    '@/components/ui/kpi-ribbon': { KpiRibbon: () => null },
    '@/components/dashboard/bist-session-status': { BistSessionStatus: () => null },
  });
  function render() {
    hook.reset();
    const tree = nodes(page.default());
    return label => tree.find(node => node.type === 'button' && text(node) === label);
  }
  let button = render();
  button('Daha eski kayıtlar').props.onClick();
  button = render();
  assert.equal(query.refetchInterval, false);
  await query.queryFn({ signal });
  assert.equal(requests.at(-1).before, '1.2.50');

  button('Hata').props.onClick();
  button = render();
  await query.queryFn({ signal });
  assert.equal(requests.at(-1).before, undefined);
  assert.equal(requests.at(-1).level, 'ERROR');

  button('Daha eski kayıtlar').props.onClick();
  username = 'other';
  render();
  await query.queryFn({ signal });
  assert.equal(requests.at(-1).before, undefined);
});
