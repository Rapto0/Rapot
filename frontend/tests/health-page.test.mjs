import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { load, primitives } from './view-harness.mjs';


function health(allowed, response = {}) {
  const queries = [], requests = [];
  const page = load('../src/app/health/page.tsx', { ...primitives,
    react: React,
    '@/lib/hooks/use-session': { useSession: () => allowed ? { user: { username: 'admin', is_admin: true }, expiresAt: 123 } : null },
    '@tanstack/react-query': { useQuery: options => {
      queries.push(options);
      return { data: [], ...response };
    } },
    '@/lib/api/client': { fetchLogs: n => requests.push(['logs', n]) },
    '@/lib/hooks/use-health': { useApiHealth: () => ({ apiState: 'unknown', label: 'Bilinmiyor' }), useAlarmRuntimeHealth: () => ({ label: 'Doğrulanamadı', lastCycle: null, telegramConfigured: null }) },
    '@/components/ui/kpi-ribbon': { KpiRibbon: () => null },
    '@/components/dashboard/bist-session-status': { BistSessionStatus: () => 'Seans kapalı' },
    '@/components/ui/input': { Input: 'input' },
  });
  return { html: renderToStaticMarkup(React.createElement(page.default)), queries, requests };
}

test('health exposes data availability and user alarm runtime without any scan query or history', async () => {
  const h = health(true);
  assert.match(h.html, /Veri kaynağı yapılandırılmadı/);
  assert.match(h.html, /Binance/);
  assert.equal(h.queries.length, 1);
  assert.match(h.html, /Sunucu alarm motoru/); assert.match(h.html, /Telegram yalnız kendi alarmınızda/);
  assert.doesNotMatch(h.html, /Tarama geçmişi|Tarama arşivi|COMBO|HUNTER|Sinyal/);
  await h.queries[0].queryFn();
  assert.deepEqual(h.requests, [['logs', 120]]);
  assert.ok(h.queries.every(q => q.refetchIntervalInBackground === false));
});

test('anonymous health hides previously cached private log rows and disables queries', () => {
  const h = health(false, { data: [{ id: 1, message: 'PRIVATE_SENTINEL', timestamp: 'now', level: 'INFO' }] });
  assert.ok(h.queries.every(q => q.enabled === false));
  assert.doesNotMatch(h.html, /PRIVATE_SENTINEL/); assert.match(h.html, /Giriş yap/);
  assert.deepEqual(h.requests, []);
});
