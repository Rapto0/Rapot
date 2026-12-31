import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import * as React from 'react';
import * as icons from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { load, hooks, nodes, text, primitives } from './view-harness.mjs';
const admin = { user: { username: 'admin', is_admin: true, disabled: false }, expiresAt: 123 };
const aiContext = load('../src/lib/ai-analysis-context.ts');
const labels = load('../src/lib/market-data-label.ts');
const trackerContext = load('../src/lib/rsi-tracker.ts');
const research = load('../src/lib/research-templates.ts', {
  '@/lib/ai-analysis-context': aiContext, '@/lib/rsi-tracker': trackerContext,
});

test('research JSON round-trips saved parameters without transferring record identity', () => {
  const template = { name: 'Karma portföy', operation: 'portfolio', params: { positions: [{ symbol: 'BTCUSDT', units: 0.01 }] } };
  const saved = { id: 'server-id', updated_at: 'revision', ...template };
  const exported = research.exportResearchTemplates([saved]);
  assert.deepEqual(JSON.parse(exported), { version: 1, templates: [template] });
  for (const source of [exported, '\uFEFF' + exported, JSON.stringify(saved), JSON.stringify([saved]),
    JSON.stringify({ exportedAt: '2026-12-10', count: 1, studies: [saved] })]) {
    assert.equal(JSON.stringify(research.parseResearchImport(source)), JSON.stringify([template]));
  }
  assert.throws(() => research.parseResearchImport('{"version":2,"templates":[]}'), /sürümü/);
  assert.throws(() => research.parseResearchImport('{"name":"N","operation":"search","params":[]}'), /nesnesi/);
  assert.throws(() => research.parseResearchImport('{"name":"N","operation":"search","params":{"values":[1e400]}}'), /sonlu/);
});

test('research carries an explicit symbol and market into each destination parser', () => {
  const candidates = research.researchSymbols({
    symbol: 'THYAO.IS', symbols: ['THYAO', 'BTCUSDT'], positions: [{ ticker: 'ethtry', market_type: 'Kripto' }, { symbol: 'BTCUSDT', market: 'BINANCE' }],
  });
  assert.deepEqual(Array.from(candidates, item => [item.symbol, item.market]), [
    ['THYAO', 'BIST'], ['BTCUSDT', 'Kripto'], ['ETHTRY', 'Kripto'],
  ]);
  const chart = load('../src/lib/chart-route.ts');
  for (const { symbol, market } of candidates) {
    const links = research.researchSymbolLinks(symbol, market);
    const params = route => Object.fromEntries(new URL(route, 'http://localhost').searchParams);
    assert.equal(chart.resolveChartSelection(params(links.chart)).symbol, symbol);
    assert.equal(chart.resolveChartSelection(params(links.chart)).market, market);
    assert.equal(aiContext.resolveAnalysisContext(params(links.ai)).symbol, symbol);
    assert.equal(aiContext.resolveAnalysisContext(params(links.ai)).market_type, market);
    assert.equal(trackerContext.parseTrackerUrlState(links.tracker.split('?')[1]).search, symbol);
    assert.equal(trackerContext.parseTrackerUrlState(links.tracker.split('?')[1]).market, market);
  }
  assert.equal(research.researchSymbolLinks('THYAO?market=Kripto', 'BIST'), null);
});

test('retired signal route redirects without fetching history; navigation prioritizes alarms and retains trades', () => {
  const calls = [];
  const page = load('../src/app/signals/page.tsx', { 'next/navigation': { redirect: value => calls.push(value) } });
  page.default(); assert.deepEqual(calls, ['/alarms']);
  const { navigation } = load('../src/components/layout/navigation.ts', { 'lucide-react': icons });
  assert.ok(!navigation.some(item => item.href === '/signals'));
  for (const href of ['/chart', '/alarms', '/trades', '/scanner', '/ai', '/research']) assert.ok(navigation.some(item => item.href === href));
});

test('legacy signal REST and socket entry points are absent, while native indicator calculation remains', () => {
  for (const file of ['lib/api/signals-api.ts', 'lib/hooks/use-signals.ts', 'lib/realtime/signals.ts', 'lib/signal-export.ts', 'components/scanner/scan-status.tsx']) {
    assert.ok(!existsSync(new URL(`../src/${file}`, import.meta.url)), file);
  }
  const chart = readFileSync(new URL('../src/components/charts/advanced-chart.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(chart, /fetchSignals|chart-watchlist-signals-feed|href="\/signals"|WatchlistSignalFeed/);
  assert.match(chart, /workerComputationState\.overlays\.combo/); assert.match(chart, /workerComputationState\.overlays\.hunter/);
});

function workspace(session, options = {}) {
  const queries = [], calls = [];
  const response = { data: { watchlists: [{ id: 'id / ? test', name: 'PRIVATE_LIST', symbols: [{ symbol: 'THYAO', market_type: 'BIST' }] }] }, ...options };
  const href = load('../src/lib/server-watchlists.ts');
  const component = load('../src/components/dashboard/alarm-workspace.tsx', { ...primitives,
    '@tanstack/react-query': { useQuery: value => { queries.push(value); return { ...response, refetch: () => calls.push('refresh') }; } },
    '@/lib/api/advanced-alarms-api': { fetchServerWatchlists: signal => calls.push(signal) },
    '@/lib/hooks/use-health': { useAlarmRuntimeHealth: () => ({ label: 'Doğrulanamadı' }) },
    '@/lib/hooks/use-session': { useSession: () => session }, '@/lib/server-watchlists': href,
  });
  return { tree: component.AlarmWorkspace(), queries, calls };
}

test('dashboard lists link to the selected server list, never creating or enabling an alarm', async () => {
  const h = workspace(admin); const links = nodes(h.tree).filter(node => node.type === 'a');
  assert.ok(links.some(node => node.props.href === '/chart?serverList=id%20%2F%20%3F%20test'));
  assert.ok(links.some(node => node.props.href === '/alarms?serverList=id%20%2F%20%3F%20test&action=new'));
  assert.ok(links.some(node => node.props.href === '/alarms?serverList=id%20%2F%20%3F%20test'));
  assert.deepEqual(h.calls, []); assert.equal(h.queries[0].enabled, true);
  const signal = new AbortController().signal; await h.queries[0].queryFn({ signal });
  assert.deepEqual(h.calls, [signal]); assert.equal(h.queries[0].refetchIntervalInBackground, false);
});

test('dashboard never exposes cached list names to guests, disabled accounts or non-admins', () => {
  for (const session of [null, { ...admin, user: { ...admin.user, disabled: true } }, { ...admin, user: { ...admin.user, is_admin: false } }]) {
    const h = workspace(session); assert.equal(h.queries[0].enabled, false);
    assert.doesNotMatch(text(h.tree), /PRIVATE_LIST/); assert.match(text(h.tree), /yönetici girişi/); assert.deepEqual(h.calls, []);
  }
});

test('dashboard keeps previous list rows on refresh failure but clearly marks the failure', () => {
  const h = workspace(admin, { isError: true }); assert.match(text(h.tree), /PRIVATE_LIST/);
  assert.match(text(h.tree), /Listeler yenilenemedi/);
  nodes(h.tree).find(node => node.type === 'button').props.onClick(); assert.deepEqual(h.calls, ['refresh']);
});

function aiHarness(respond = async () => ({ inspection: { timeframes: [] }, structured_analysis: { error_code: 'generation_error' } }), options = {}) {
  const state = hooks(), calls = [], reads = [];
  const component = load('../src/components/ai/ai-terminal.tsx', { ...primitives, react: state.react, 'lucide-react': icons,
    '@/lib/market-data-label': labels,
    '@/lib/ai-analysis-context': aiContext,
    '@/lib/api/client': {
      fetchAIAnalysis: async (params, signal) => { calls.push(params); return respond(signal); },
      fetchAnalysis: async (id, signal) => { reads.push({ id, signal }); return options.read(id, signal); },
    },
    '@/lib/api/core': { ApiError: class ApiError extends Error {} },
    '@/lib/hooks/use-analyses': { useRecentAnalyses: () => ({ data: options.recent ?? [], refetch() {} }) },
    '@/components/indicators/strategy-inspector-panel': { StrategyInspectorPanel: 'indicator-inspector' },
    '@/lib/hooks/use-private-market': { usePrivateMarket: () => ({ allowed: true, sessionKey: 'admin:123' }) },
  }, '\nexport { ManualAITerminal };');
  return { calls, reads, render() { state.reset(); return component.ManualAITerminal({ initialContext: options.context }); } };
}

test('manual AI retains COMBO/HUNTER and timeframe inputs; only explicit analysis invokes paid work', async () => {
  const h = aiHarness(); let tree = h.render();
  assert.deepEqual(h.calls, []); assert.ok(nodes(tree).some(node => node.type === 'indicator-inspector'));
  const change = (label, value) => { nodes(tree).find(node => node.props['aria-label'] === label).props.onChange({ target: { value } }); tree = h.render(); };
  change('Analiz sembolü', 'garan'); change('Gösterge', 'COMBO'); change('Piyasa', 'BIST'); change('Periyot', '1W');
  assert.deepEqual(h.calls, []);
  await nodes(tree).find(node => node.type === 'button' && text(node).includes('AI Yorumla')).props.onClick();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls)), [{ symbol: 'GARAN', strategy: 'COMBO', market_type: 'BIST', timeframe: '1W' }]);
});

test('cancelling manual AI aborts the browser request and ignores its late model response', async () => {
  let signal, complete;
  const h = aiHarness(requestSignal => { signal = requestSignal; return new Promise(resolve => { complete = resolve; }); });
  let tree = h.render();
  nodes(tree).find(node => node.props['aria-label'] === 'Analiz sembolü').props.onChange({ target: { value: 'THYAO' } });
  tree = h.render();
  const pending = nodes(tree).find(node => node.type === 'button' && text(node).includes('AI Yorumla')).props.onClick();
  tree = h.render();
  nodes(tree).find(node => node.type === 'button' && text(node).includes('Beklemeyi iptal et')).props.onClick();
  assert.equal(signal.aborted, true);
  complete({ structured_analysis: { error_code: 'generation_error' }, inspection: { timeframes: [] } });
  await pending;
  assert.match(text(h.render()), /Analiz sonucunu bekleme iptal edildi/);
  assert.doesNotMatch(text(h.render()), /AI modeli kullanılabilir/);
});

test('manual AI guest page does not mount private query or calculation components', () => {
  const component = load('../src/components/ai/ai-terminal.tsx', { ...primitives, react: React, 'lucide-react': icons,
    '@/lib/market-data-label': labels,
    '@/lib/ai-analysis-context': aiContext,
    '@/lib/api/core': { ApiError: class ApiError extends Error {} },
    '@/lib/api/client': {}, '@/lib/hooks/use-analyses': { useRecentAnalyses() { throw Error('private query mounted'); } },
    '@/components/indicators/strategy-inspector-panel': { StrategyInspectorPanel() { throw Error('calculator mounted'); } },
    '@/lib/hooks/use-private-market': { usePrivateMarket: () => ({ allowed: false, sessionKey: 'guest' }) },
  });
  assert.match(renderToStaticMarkup(React.createElement(component.AITerminal)), /Giriş yap/);
});

test('AI links prefill the validated selection and leave both computations idle', async () => {
  const page = load('../src/app/ai/page.tsx', { '@/lib/ai-analysis-context': aiContext, '@/components/ai/ai-terminal': { AITerminal: 'ai-terminal' } });
  const route = await page.default({ searchParams: Promise.resolve({ symbol: [' btcusdt ', 'ETHUSDT'], market: 'kripto', strategy: 'combo', timeframe: 'W-FRI' }) });
  const context = route.props.initialContext;
  assert.equal(aiContext.analysisHref(context), '/ai?symbol=BTCUSDT&market=Kripto&strategy=COMBO&timeframe=1W');
  assert.equal(aiContext.resolveAnalysisContext({ symbol: '../BTCUSDT', timeframe: 'constructor' }).symbol, '');
  const h = aiHarness(undefined, { context });
  const fields = nodes(h.render());
  assert.equal(fields.find(node => node.props['aria-label'] === 'Analiz sembolü').props.value, 'BTCUSDT');
  assert.equal(fields.find(node => node.type === 'indicator-inspector').props.selectedStrategy, 'COMBO');
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.reads, []);
});

test('archive reads use the latest selection and replay only on an explicit request', async () => {
  const rows = [1, 2].map(id => ({ id, symbol: `THYAO${id}`, signalId: null, scenarioName: 'MANUAL_COMBO_W-FRI', createdAt: '2026-12-13T00:00:00Z' }));
  const record = id => ({ id, symbol: `THYAO${id}`, market_type: 'BIST', signal_id: null,
    scenario_name: 'MANUAL_COMBO_W-FRI', analysis_text: `Kayıt ${id}\n\nİkinci satır`, confidence_score: 80,
    created_at: '2026-12-13T00:00:00Z', structured_analysis: null, archived_timeframes: [] });
  let completeFirst;
  const h = aiHarness(undefined, { recent: rows, read: id => id === 1 ? new Promise(resolve => { completeFirst = resolve; }) : Promise.resolve(record(id)) });
  const button = (tree, value) => nodes(tree).find(node => node.type === 'button' && text(node).includes(value));
  const first = button(h.render(), 'THYAO1').props.onClick();
  await button(h.render(), 'THYAO2').props.onClick();
  assert.equal(h.reads[0].signal.aborted, true);
  assert.deepEqual(h.reads.map(read => read.id), [1, 2]);
  assert.deepEqual(h.calls, []);
  completeFirst(record(1)); await first;
  const shown = h.render();
  assert.match(text(shown), /Kayıt 2\n\nİkinci satır/);
  assert.doesNotMatch(text(shown), /Kayıt 1\n\nİkinci satır/);
  await button(shown, 'Yeniden yorumla').props.onClick();
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls)), [{ symbol: 'THYAO2', market_type: 'BIST', strategy: 'COMBO', timeframe: '1W' }]);
});

test('manual analysis history is session scoped and excludes legacy linked signal rows', async () => {
  let allowed = false, query;
  const hook = load('../src/lib/hooks/use-analyses.ts', {
    './use-private-market': { usePrivateMarket: () => ({ allowed, sessionKey: allowed ? 'admin:123' : 'guest' }) },
    '@tanstack/react-query': { useQuery: options => { query = options; return {}; } },
    '@/lib/api/client': { fetchAnalyses: async () => [{ id: 1, signal_id: null }, { id: 2, signal_id: 99 }], transformAnalysis: value => value },
  });
  hook.useRecentAnalyses(16); assert.equal(query.enabled, false);
  allowed = true; hook.useRecentAnalyses(16); assert.equal(query.enabled, true);
  assert.ok(query.queryKey.includes('admin:123')); assert.deepEqual((await query.queryFn({ signal: new AbortController().signal })).map(row => row.id), [1]);
});

test('standalone COMBO/HUNTER inspection remains explicit and uses its current calculation endpoint', async () => {
  const state = hooks(), calls = [];
  const inspector = load('../src/components/indicators/strategy-inspector-panel.tsx', { ...primitives,
    '@/lib/market-data-label': labels,
    react: state.react, 'lucide-react': icons,
    '@/lib/ai-analysis-context': aiContext,
    '@/lib/api/client': { fetchStrategyInspector: async params => { calls.push(params); return { timeframes: [], indicator_order: [], indicator_labels: {} }; } },
  });
  const render = () => { state.reset(); return inspector.StrategyInspectorPanel({ selectedSymbol: 'THYAO', selectedMarketType: 'BIST' }); };
  let tree = render(); assert.deepEqual(calls, []);
  const strategy = nodes(tree).find(node => node.type === 'select' && node.props.value === 'HUNTER');
  strategy.props.onChange({ target: { value: 'COMBO' } }); tree = render(); assert.deepEqual(calls, []);
  await nodes(tree).find(node => node.type === 'button' && text(node) === 'Hesapla').props.onClick();
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ symbol: 'THYAO', strategy: 'COMBO', market_type: 'BIST' }]);
});
