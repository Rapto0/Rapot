import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as runtime from 'react/jsx-runtime';
import { hooks, nodes } from './view-harness.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const transpile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
function load(source, imports = {}, globals = {}) {
  const context = vm.createContext({ exports: {}, ...globals, require(name) { assert.ok(Object.hasOwn(imports, name), name); return imports[name]; } });
  vm.runInContext(transpile(source), context);
  return context.exports;
}
const helperSource = read('../src/lib/chart-time.ts');
const helper = load(helperSource);
const chartSource = read('../src/components/charts/advanced-chart.tsx');
const chartAst = ts.createSourceFile('advanced-chart.tsx', chartSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const constantsSource = read('../src/components/charts/chart-constants.ts');
const constantsAst = ts.createSourceFile('chart-constants.ts', constantsSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const paneSource = read('../src/components/charts/indicator-pane.tsx');
const paneAst = ts.createSourceFile('indicator-pane.tsx', paneSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const parserNames = new Set(['DATE_ONLY_RE', 'INTRADAY_RE', 'parseChartTimeToUnix', 'formatTime', 'deduplicateByTime', 'findNearestSeriesPointByTime']);
const parserSource = constantsAst.statements.filter(node => ts.isVariableStatement(node)
  && node.declarationList.declarations.some(declaration => parserNames.has(declaration.name.getText(constantsAst))))
  .map(node => node.getText(constantsAst)).join('\n');
const parser = load(parserSource);
const istanbul = helper.createChartTimeFormatters(helper.chartTimeZone('BIST'));
const utc = helper.createChartTimeFormatters(helper.chartTimeZone('Kripto'));
const epoch = Date.parse('2026-10-02T07:00:00Z') / 1000;
const tick = (formatter, time, kind = 3) => formatter.tickMarkFormatter(time, kind, 'en-US');

test('BIST history offsets and UTC stream epochs both display 10:00 without shifting their instant', () => {
  for (const input of ['2026-10-02T10:00:00+03:00', '2026-10-02T07:00:00Z']) {
    const actual = parser.formatTime(input);
    assert.equal(actual, epoch);
    assert.equal(tick(istanbul, actual), '10:00');
    assert.match(istanbul.timeFormatter(actual), /10:00/);
    assert.match(istanbul.timeFormatter(input), /10:00/);
  }
  assert.equal(tick(istanbul, epoch, 4), '10:00:00');
  assert.equal(istanbul.label, 'Türkiye saati (UTC+3)');
});

test('day and year boundaries follow Istanbul for instants and UTC for crypto', () => {
  const boundary = Date.parse('2025-12-31T21:30:00Z') / 1000;
  assert.equal(tick(istanbul, boundary), '00:30');
  assert.equal(tick(istanbul, boundary, 0), '2026');
  assert.equal(tick(istanbul, boundary, 2), '01');
  assert.equal(tick(utc, boundary), '21:30');
  assert.equal(tick(utc, boundary, 0), '2025');
  assert.equal(tick(utc, boundary, 2), '31');
  assert.equal(tick(istanbul, Date.parse('2026-10-02T00:00:00+03:00') / 1000), '00:00');
});

test('BusinessDay and daily date strings retain their calendar date without a time or offset', () => {
  const businessDay = Object.freeze({ year: 2026, month: 1, day: 1 });
  assert.equal(parser.formatTime('2026-01-01'), '2026-01-01');
  assert.equal(parser.parseChartTimeToUnix('2026-01-01'), Date.parse('2026-01-01T00:00:00Z') / 1000);
  for (const formatter of [istanbul, utc]) {
    assert.equal(formatter.timeFormatter(businessDay), formatter.timeFormatter('2026-01-01'));
    assert.doesNotMatch(formatter.timeFormatter(businessDay), /\d{2}:\d{2}/);
    assert.equal(tick(formatter, businessDay, 2), '01');
    assert.equal(tick(formatter, '2026-01-01', 0), '2026');
  }
  assert.equal(istanbul.timeFormatter(businessDay), utc.timeFormatter(businessDay));
});

test('historical Istanbul uses the real winter and summer offsets instead of adding a fixed three hours', () => {
  assert.equal(tick(istanbul, Date.parse('2015-01-15T07:00:00Z') / 1000), '09:00');
  assert.equal(tick(istanbul, Date.parse('2015-07-15T07:00:00Z') / 1000), '10:00');
  assert.equal(tick(istanbul, Date.parse('2026-01-15T07:00:00Z') / 1000), '10:00');
});

test('crypto and legacy naive crypto parsing retain UTC semantics', () => {
  for (const input of ['2026-10-02 07:00:00', '2026-10-02T07:00:00', '2026-10-02T07:00']) {
    assert.equal(parser.parseChartTimeToUnix(input), epoch);
    assert.equal(tick(utc, parser.formatTime(input)), '07:00');
    assert.match(utc.timeFormatter(input), /07:00/);
  }
  assert.match(utc.timeFormatter(epoch), /07:00/);
  assert.equal(utc.label, 'UTC');
});

test('formatting and actual chart parsing are independent of the host timezone', () => {
  const child = `const vm = require('node:vm'); const helper = {exports:{}}; const parser = {exports:{}};
    vm.runInNewContext(${JSON.stringify(transpile(helperSource))}, helper);
    vm.runInNewContext(${JSON.stringify(transpile(parserSource))}, parser);
    const local = helper.exports.createChartTimeFormatters('Europe/Istanbul');
    const utc = helper.exports.createChartTimeFormatters('UTC');
    const result = ['2026-10-02T10:00:00+03:00', '2026-10-02T07:00:00Z', '2026-10-02 07:00:00'].map(value => {
      const instant = parser.exports.parseChartTimeToUnix(value);
      return [instant, local.timeFormatter(instant), utc.timeFormatter(instant)];
    }); console.log(JSON.stringify(result));`;
  const outputs = ['UTC', 'America/Los_Angeles', 'Asia/Tokyo', 'Europe/Istanbul'].map(TZ =>
    execFileSync(process.execPath, ['-e', child], { env: { ...process.env, TZ }, encoding: 'utf8' }).trim());
  assert.ok(outputs.every(output => output === outputs[0]));
});

test('unsupported or unrepresentable times have an empty label rather than breaking chart rendering', () => {
  for (const value of [null, undefined, NaN, Infinity, 1e20, '', 'not-a-date', {}]) {
    assert.equal(istanbul.timeFormatter(value), '');
    assert.equal(tick(istanbul, value), '');
  }
});

function findNodes(node, predicate, result = []) {
  if (predicate(node)) result.push(node);
  ts.forEachChild(node, child => { findNodes(child, predicate, result); });
  return result;
}
test('both real chart update effects switch axis and crosshair formatters without retaining the previous market', () => {
  const effects = [
    ...findNodes(chartAst, node => ts.isCallExpression(node) && node.expression.getText(chartAst) === 'useEffect'
      && node.arguments[0].getText(chartAst).includes('timeFormattersRef.current = timeFormatters')).map(node => ({ node, ast: chartAst })),
    ...findNodes(paneAst, node => ts.isCallExpression(node) && node.expression.getText(paneAst) === 'useEffect'
      && node.arguments[0].getText(paneAst).includes('timeFormattersRef.current = timeFormatters')).map(node => ({ node, ast: paneAst })),
  ];
  assert.equal(effects.length, 2, 'Main and every indicator pane have their own formatter update');
  for (const { node: effect, ast } of effects) {
    assert.equal(effect.arguments[1].getText(ast), '[timeFormatters]');
    const applied = [];
    const ref = { current: { applyOptions: value => applied.push(value) } };
    const context = vm.createContext({ exports: {}, timeFormatters: istanbul, timeFormattersRef: { current: null }, chartInstance: ref, chartRef: ref });
    vm.runInContext(transpile(`exports.update = ${effect.arguments[0].getText(ast)};`), context);
    context.exports.update();
    assert.equal(applied[0].timeScale.tickMarkFormatter(epoch, 3, 'en'), '10:00');
    context.timeFormatters = utc;
    context.exports.update();
    assert.equal(applied[1].timeScale.tickMarkFormatter(epoch, 3, 'en'), '07:00');
    assert.match(applied[1].localization.timeFormatter(epoch), /07:00/);
    assert.equal(context.timeFormattersRef.current, utc, 'A later dynamic import reads the latest zone');
  }
});

function mainChartLifecycleHarness() {
  const effects = findNodes(chartAst, node => ts.isCallExpression(node) && node.expression.getText(chartAst) === 'useEffect');
  const visibility = effects.find(node => node.arguments[0].getText(chartAst).includes('showMainTimeScaleRef.current = showMainTimeScale'));
  const creation = effects.find(node => node.arguments[0].getText(chartAst).includes('const candlestickSeries = createPriceSeries'));
  assert.ok(visibility && creation);
  const charts = [];
  const previousDependencies = [];
  const cleanups = [];
  const resizeObservers = new Set();
  const container = { clientWidth: 900, clientHeight: 500, addEventListener() {}, removeEventListener() {} };
  const pending = [];
  let effectIndex = 0;
  let fits = 0;
  const chartInstance = { current: null };
  const seriesInstance = { current: null };
  const context = vm.createContext({
    exports: {}, chartInstance, seriesInstance, kind: 'candle', chartReady: null, showVolume: false,
    createPriceSeries: chart => chart.addSeries(), chartLayers: () => ({}), showMainTimeScaleRef: { current: true },
    chartContainerRef: { current: container }, markersInstance: { current: null },
    timeFormattersRef: { current: istanbul }, chartColors: {},
    cursor: { subscribe() { return () => {}; } },
    plottedPriceRef: { current: null }, styleRange: { current: null },
    setChartReady() {}, syncIndicatorPanesToMainRange() {}, requestOverlayProjectionRefresh() {},
    ResizeObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(target) { assert.equal(target, container); resizeObservers.add(this.callback); }
      disconnect() { resizeObservers.delete(this.callback); }
    },
    useEffect(callback, dependencies) {
      const index = effectIndex++;
      const previous = previousDependencies[index];
      if (!previous || dependencies.some((value, i) => !Object.is(value, previous[i]))) {
        pending.push(() => { cleanups[index]?.(); cleanups[index] = callback(); });
      }
      previousDependencies[index] = dependencies;
    },
    require(name) {
      assert.equal(name, 'lightweight-charts');
      return {
        ColorType: { Solid: 'solid' }, CrosshairMode: { Normal: 0 }, CandlestickSeries: {},
        createChart(_container, options) {
          const chart = {
            options, removed: false, range: { from: 12, to: 34 },
            addSeries() { return { data: [], setData(data) { this.data = data; } }; },
            applyOptions(next) {
              for (const [key, value] of Object.entries(next)) {
                this.options[key] = value && typeof value === 'object' ? { ...this.options[key], ...value } : value;
              }
            },
            resize(width, height) { this.applyOptions({ width, height }); },
            remove() { this.removed = true; }, subscribeCrosshairMove() {},
            timeScale() {
              return { subscribeVisibleLogicalRangeChange() {}, unsubscribeVisibleLogicalRangeChange() {},
                getVisibleLogicalRange: () => chart.range, fitContent() { fits++; } };
            },
          };
          charts.push(chart);
          return chart;
        },
      };
    },
  });
  // Execute the real component effects with React-style dependency scheduling.
  vm.runInContext(transpile(`exports.render = (showMainTimeScale) => {
    ${visibility.getText(chartAst)};
    ${creation.getText(chartAst)};
  };`), context);
  return {
    charts, chartInstance, seriesInstance, get fits() { return fits; },
    render(visible) {
      effectIndex = 0;
      context.exports.render(visible);
      while (pending.length) pending.shift()();
    },
    unmount() { cleanups.forEach(cleanup => cleanup?.()); },
    resize(width, height) {
      Object.assign(container, { clientWidth: width, clientHeight: height });
      resizeObservers.forEach(callback => callback());
    },
    observerCount: () => resizeObservers.size,
    flush: () => new Promise(resolve => setImmediate(resolve)),
  };
}

test('adding and removing an indicator pane retains the populated main chart and its zoom', async () => {
  const harness = mainChartLifecycleHarness();
  harness.render(true);
  await harness.flush();
  const chart = harness.chartInstance.current;
  const series = harness.seriesInstance.current;
  const candles = Object.freeze([Object.freeze({ time: epoch, open: 10, high: 12, low: 9, close: 11 })]);
  series.setData(candles);
  const range = chart.range;
  for (const visible of [false, true, false, true]) {
    harness.render(visible);
    await harness.flush();
    assert.equal(harness.charts.length, 1, 'Pane changes must not replace the populated chart');
    assert.equal(harness.chartInstance.current, chart);
    assert.equal(harness.seriesInstance.current, series);
    assert.equal(series.data, candles);
    assert.equal(chart.range, range);
    assert.equal(chart.removed, false);
    assert.equal(chart.options.timeScale.visible, visible);
    assert.equal(chart.options.rightPriceScale.scaleMargins.bottom, visible ? 0.05 : 0.2);
  }
  assert.equal(harness.fits, 0, 'Changing pane visibility must not reset the user zoom');
});

test('a pane opened while the chart module loads uses the latest axis visibility on creation', async () => {
  const harness = mainChartLifecycleHarness();
  harness.render(true);
  harness.render(false);
  await harness.flush();
  assert.equal(harness.charts.length, 1);
  assert.equal(harness.chartInstance.current.options.timeScale.visible, false);
  assert.equal(harness.chartInstance.current.options.rightPriceScale.scaleMargins.bottom, 0.2);
});

test('changes in the canvas size reuse the existing chart and release its resize observer on unmount', async () => {
  const harness = mainChartLifecycleHarness();
  harness.render(true);
  await harness.flush();
  const chart = harness.chartInstance.current;
  harness.resize(670, 500);
  assert.equal(chart.options.width, 670, 'Opening the drawer needs no viewport resize event');
  harness.resize(900, 780);
  assert.equal(harness.chartInstance.current, chart);
  assert.equal(chart.options.height, 780);
  assert.equal(harness.fits, 0);
  harness.resize(0, 0);
  assert.equal(chart.options.height, 780, 'A temporarily hidden canvas retains its size');
  assert.equal(harness.observerCount(), 1);
  harness.unmount();
  assert.equal(chart.removed, true);
  assert.equal(harness.observerCount(), 0);
});

function indicatorPaneHarness() {
  const slots = [], pending = [], effects = [], charts = [], registrations = [], observers = [];
  let cursor = 0;
  const sameDeps = (before, after) => before?.length === after.length && after.every((value, i) => Object.is(before[i], value));
  const react = {
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = value; }]; },
    useMemo(create, deps) { const i = cursor++; if (!sameDeps(slots[i]?.deps, deps)) slots[i] = { deps, value: create() }; return slots[i].value; },
    useEffect(setup, deps) {
      const i = cursor++;
      if (!sameDeps(effects[i]?.deps, deps)) pending.push(() => {
        effects[i]?.cleanup?.();
        effects[i] = { deps, cleanup: setup() };
      });
    },
  };
  const toolkit = {
    ColorType: { Solid: 'solid' }, CrosshairMode: { Normal: 0 }, LineSeries: 'line', HistogramSeries: 'histogram',
    createChart() {
      const chart = {
        series: [], removed: 0, range: null, options: [], crosshair: null,
        addSeries(kind) {
          const series = {
            kind, sets: 0, updates: [], levels: [], createPriceLine(options) { this.levels.push(options.price); },
            setData(points) { this.sets++; points.forEach(mutateDate); },
            update(point) { this.updates.push(point.value); mutateDate(point); },
          };
          chart.series.push(series);
          return series;
        },
        subscribeCrosshairMove(handler) { this.move = handler; },
        unsubscribeCrosshairMove() { this.move = null; },
        removeSeries(series) { chart.series.splice(chart.series.indexOf(series), 1); },
        remove() { chart.removed++; },
        applyOptions(options) { chart.options.push(options); },
        resize() {},
        timeScale: () => ({ getVisibleLogicalRange: () => chart.range, setVisibleLogicalRange: range => { chart.range = range; } }),
        setCrosshairPosition(value, time) { chart.crosshair = { value, time }; },
        clearCrosshairPosition() { chart.crosshair = null; },
      };
      charts.push(chart);
      return chart;
    },
  };
  function mutateDate(point) {
    if (typeof point.time === 'string') point.time = { year: 2026, month: 10, day: 2 };
  }
  const models = load(read('../src/components/charts/indicator-pane-data.ts'), { './chart-constants': parser });
  const pane = load(paneSource, {
    react,
    'react/jsx-runtime': runtime,
    'lucide-react': { X: () => null },
    '@/components/ui/icon-button': { IconButton: 'button' },
    '@/lib/chart-time': helper,
    './chart-constants': { ...parser, normalizeHorzTimeToUnix: time => time, chartColors: { indicators: {} } },
    './indicator-pane-data': models,
    'lightweight-charts': toolkit,
  }, {
    window: { requestAnimationFrame: callback => { callback(); return 1; }, cancelAnimationFrame() {} },
    ResizeObserver: class {
      constructor() { observers.push(this); }
      observe() { this.active = true; }
      disconnect() { this.active = false; }
    },
  });
  const mainRange = { from: 1, to: 15 };
  const container = { clientWidth: 800, clientHeight: 120, addEventListener() {}, removeEventListener() {} };
  const props = {
    indicator: { id: 'rsi', params: { period: 14 }, meta: { id: 'rsi', shortName: 'RSI' } }, dataScope: 'BIST:THYAO:1d',
    mainChartRef: { current: { timeScale: () => ({ getVisibleLogicalRange: () => mainRange }) } },
    timeZone: helper.chartTimeZone('BIST'), showTimeScale: true, candles: [], precomputedSeries: null,
    hoveredUnixTime: null, onChartReady: (id, chart) => registrations.push([id, chart]), onRemove() {},
  };
  return {
    charts, registrations, observers, mainRange,
    render(changes = {}) {
      Object.assign(props, changes);
      cursor = 0;
      const node = pane.IndicatorPane(props);
      node.props.children.at(-1).props.ref.current = container;
      while (pending.length) pending.shift()();
    },
    unmount() { effects.forEach(effect => effect.cleanup?.()); },
    flush: () => new Promise(resolve => setImmediate(resolve)),
  };
}

test('indicator pane updates the last bar and appends, preserving canvas, range and calendar dates', async () => {
  const harness = indicatorPaneHarness();
  const candles = ['2026-10-01', '2026-10-02'].map(time => ({ time }));
  const data = values => ({ kind: 'line', line: values.map(([time, value]) => ({ time, value })) });
  const first = data([['2026-10-01', 40], ['2026-10-02', 45]]);
  harness.render({ candles, precomputedSeries: first });
  await harness.flush();
  harness.render();
  const [chart] = harness.charts;
  const [series] = chart.series;
  assert.equal(series.sets, 1);
  harness.render({ precomputedSeries: data([['2026-10-01', 40], ['2026-10-02', 48]]),
    hoveredUnixTime: parser.parseChartTimeToUnix('2026-10-02') });
  harness.render({ candles: [...candles, { time: '2026-10-03' }], showTimeScale: false,
    precomputedSeries: data([['2026-10-01', 40], ['2026-10-02', 48], ['2026-10-03', 51]]) });
  assert.equal(series.sets, 1);
  assert.deepEqual(series.updates, [48, 51]);
  assert.deepEqual(chart.crosshair, { value: 48, time: '2026-10-02' });
  assert.equal(chart.range, harness.mainRange);
  assert.equal(chart.options.at(-1).timeScale.visible, false);
  harness.render({ precomputedSeries: data([['2026-10-01', 39], ['2026-10-02', 48], ['2026-10-03', 51]]) });
  assert.equal(series.sets, 2);
  harness.render({ dataScope: 'BIST:GARAN:1d', precomputedSeries: null });
  assert.equal(series.sets, 3);
  assert.equal(chart.crosshair, null);
  assert.equal(harness.charts.length, 1);
  assert.equal(harness.registrations.length, 1);
  harness.unmount();
  assert.equal(chart.removed, 1);
  assert.equal(harness.observers[0].active, false);
  assert.deepEqual(harness.registrations.at(-1), ['rsi', null]);
});

test('removing the pane before its import resolves does not create a late canvas', async () => {
  const harness = indicatorPaneHarness();
  harness.render();
  harness.unmount();
  await harness.flush();
  assert.equal(harness.charts.length, 0);
  assert.equal(harness.registrations.length, 0);
});

test('MACD keeps all three series and updates the histogram when its color changes', async () => {
  const harness = indicatorPaneHarness();
  const time = '2026-10-02';
  const macdResult = color => ({ kind: 'macd', macd: [{ time, value: 2 }], signal: [{ time, value: 1 }],
    histogram: [{ time, value: 1, color }] });
  harness.render({ indicator: { id: 'macd', params: {}, meta: { id: 'macd', shortName: 'MACD' } }, candles: [{ time }], precomputedSeries: macdResult('red') });
  await harness.flush();
  harness.render();
  const chart = harness.charts[0];
  const original = [...chart.series];
  harness.render({ precomputedSeries: macdResult('green') });
  assert.deepEqual(chart.series, original);
  assert.deepEqual(chart.series.map(series => series.kind), ['line', 'line', 'histogram']);
  assert.deepEqual(chart.series.map(series => series.sets), [1, 1, 1]);
  assert.deepEqual(chart.series.map(series => series.updates), [[], [], [1]]);
  harness.unmount();
});

test('chart canvas stage keeps its host ref and separates refresh errors from missing candles', () => {
  const { ChartCanvasStage } = load(read('../src/components/charts/chart-canvas-stage.tsx'), {
    'react/jsx-runtime': runtime, 'lucide-react': {}, '@/components/ui/icon-button': { IconButton: 'button' },
    '@/lib/utils': { cn: (...values) => values.filter(Boolean).join(' ') },
    './chart-data-error': { ChartDataError: 'chart-error' },
    './chart-candle-countdown': { ChartCandleCountdown: 'candle-countdown' },
  });
  const containerRef = { current: null };
  const drawingTools = runtime.jsx('drawing-tools', {});
  const props = { containerRef, overlays: [], hasIndicatorPanes: true, loading: false, fetching: false,
    error: 'Veri bekleniyor', drawingTools };
  for (const [hasCandles, mode] of [[true, 'refresh'], [false, 'fatal']]) {
    const tree = nodes(ChartCanvasStage({ ...props, hasCandles }));
    assert.ok(tree.some(item => item.props.ref === containerRef));
    assert.ok(tree.includes(drawingTools));
    assert.equal(tree.find(item => item.type === 'chart-error').props.mode, mode);
  }
});

const candleData = load(read('../src/lib/chart-candle-data.ts'));
const firstDay = Date.parse('2026-12-10T00:00:00Z');
const day = 86_400_000;
const candle = (time, close = 100) => ({ time, open: 100, high: Math.max(102, close), low: 98, close, volume: 10 });
const feedBar = (time, close, volume = 20, isClosed = false) => ({
  ...candle(time, close), symbol: 'BTCUSDT', interval: '1d', volume, isClosed,
});

test('chart merges only matching or contiguous Binance bars, keeping historical candles and calendar dates', () => {
  const history = [candle('2026-12-10'), candle('2026-12-11')];
  assert.equal(candleData.binanceChartInterval('1wk'), '1w');
  assert.equal(candleData.binanceChartInterval('1mo'), '1M');
  assert.equal(candleData.binanceChartInterval('2wk'), '1w');
  assert.equal(candleData.binanceChartInterval('3mo'), '1M');
  assert.equal(candleData.nextKlineOpen(Date.parse('2028-02-01T00:00:00Z'), '1M'), Date.parse('2028-03-01T00:00:00Z'));
  const late = feedBar(firstDay + 3 * day, 120);
  const revised = feedBar(firstDay + day, 107, 20, true);
  const next = feedBar(firstDay + 2 * day, 110);
  assert.equal(candleData.mergeChartKlines(history, [late]).length, 2);
  assert.equal(candleData.mergeChartKlines(history, [feedBar(firstDay + day, 90, 9)])[1].close, 100);
  const displayed = candleData.mergeChartKlines(history, [revised, next, late]);
  assert.deepEqual(Array.from(displayed, row => [row.time, row.close]), [
    ['2026-12-10', 100], ['2026-12-11', 107], ['2026-12-12', 110], ['2026-12-13', 120],
  ]);
  const received = candleData.recordChartKline([], revised);
  assert.equal(candleData.recordChartKline(received, feedBar(firstDay + day, 112, 22)), received);
  assert.equal(candleData.recordChartKline(received, feedBar(firstDay, 112, 22)), received);
});

test('price chart updates the last candle in place and preserves fractional viewport after a prepend', () => {
  const { paintPriceBars } = load(read('../src/lib/chart-price-series.ts'));
  const calls = [];
  const series = { update(row) { calls.push(['update', row.time]); }, setData(rows) { calls.push(['set', rows.length]); } };
  const scale = { getVisibleRange: () => ({ from: firstDay / 1000, to: firstDay / 1000 + 86_400 }),
    getVisibleLogicalRange: () => ({ from: -4.5, to: 12.5 }),
    setVisibleLogicalRange: range => calls.push(['range', range.from, range.to]),
    fitContent: () => assert.fail('Price update should keep the viewport'),
  };
  const current = [candle(1), candle(2)];
  const next = [current[0], candle(2, 116), candle(3, 120)];
  paintPriceBars(series, scale, current, next, true);
  assert.deepEqual(calls.splice(0), [['update', 2], ['update', 3]]);
  paintPriceBars(series, scale, next, [candle(-1), candle(0), ...next], true);
  assert.deepEqual(calls, [['set', 5], ['range', -2.5, 14.5]]);
});

test('history requests one exclusive cursor at a time and keeps it retryable after an error', async () => {
  const state = hooks();
  const requests = [];
  const { useChartBackfill: renderBackfill } = load(read('../src/lib/hooks/use-chart-backfill.ts'), {
    react: state.react, '@/lib/chart-candle-data': candleData, '@/lib/api/market-api': {
      fetchCandles: (_symbol, _market, _timeframe, _limit, options) => new Promise((resolve, reject) => requests.push({ options, resolve, reject })),
    },
  }, { AbortController });
  const latest = [candle('2026-12-10'), candle('2026-12-11')];
  const render = () => { state.reset(); return renderBackfill('BTCUSDT', 'Kripto', '1d', 'test', latest); };
  let screen = render();
  const failed = screen.loadOlder();
  await screen.loadOlder();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.before, firstDay);
  requests[0].reject(new Error('fixture failed'));
  await failed;
  screen = render();
  assert.equal(screen.status, 'error');
  assert.equal(screen.candles.length, 2);
  await screen.loadOlder();
  const retry = screen.loadOlder(true);
  assert.equal(requests.length, 2);
  requests[1].resolve({ candles: [candle('2026-12-09'), candle('2026-12-10', 105)] });
  await retry;
  screen = render();
  assert.equal(screen.status, 'ready');
  assert.deepEqual(Array.from(screen.candles, row => [row.time, row.close]), [
    ['2026-12-09', 100], ['2026-12-10', 100], ['2026-12-11', 100],
  ]);
  const done = screen.loadOlder();
  assert.equal(requests[2].options.before, firstDay - day);
  requests[2].resolve({ candles: [] });
  await done;
  assert.equal(render().status, 'end');
});

test('a changed chart scope aborts its older page and ignores a late response', async () => {
  const state = hooks();
  let changed;
  let cleanup;
  const requests = [];
  const { useChartBackfill: renderBackfill } = load(read('../src/lib/hooks/use-chart-backfill.ts'), {
    react: { ...state.react, useEffect(effect, [scope]) {
      if (changed !== scope) {
        cleanup?.();
        cleanup = effect();
        changed = scope;
      }
    } },
    '@/lib/chart-candle-data': candleData,
    '@/lib/api/market-api': { fetchCandles: (symbol, _market, _timeframe, _limit, { signal }) =>
      new Promise(resolve => requests.push({ symbol, resolve, signal })) },
  }, { AbortController });
  const render = (symbol) => {
    state.reset();
    return renderBackfill(symbol, 'Kripto', '1d', symbol, [candle('2026-12-11')]);
  };
  const old = render('BTCUSDT').loadOlder();
  const fresh = render('ETHUSDT').loadOlder();
  assert.equal(requests[0].signal.aborted, true);
  assert.equal(requests[1].signal.aborted, false);
  requests[1].resolve({ candles: [candle('2026-12-10', 106)] });
  await fresh;
  requests[0].resolve({ candles: [candle('2026-12-09', 116)] });
  await old;
  assert.deepEqual(Array.from(render('ETHUSDT').candles, row => row.close), [106, 100]);
  cleanup();
});

test('indicator settings use the draft and clamp values before passing changes to the chart', () => {
  const { IndicatorSettingsDialog } = load(read('../src/components/charts/indicator-settings-dialog.tsx'), {
    'react/jsx-runtime': runtime, 'lucide-react': { X: 'close' }, '@/components/ui/icon-button': { IconButton: 'button' },
  });
  const changes = [];
  const tree = nodes(IndicatorSettingsDialog({
    indicator: { meta: { name: 'RSI', defaultParams: { period: 14 }, paramSchema: [{ key: 'period', label: 'Periyot', min: 2, max: 50 }] }, params: { period: 20 } },
    params: { period: 21 }, onChange: (...args) => changes.push(args),
  }));
  const input = tree.find(item => item.type === 'input' && item.props.type === 'number');
  assert.equal(input.props.value, 21);
  assert.equal(input.props['aria-label'], 'Periyot');
  input.props.onChange({ target: { value: '75' } });
  assert.deepEqual(changes, [['period', 50]]);
});

test('an indicator replicates pointer events only and displays both horizontal thresholds', async () => {
  const harness = indicatorPaneHarness();
  const moves = [];
  harness.render({onCursor: time => moves.push(time)});
  await harness.flush();
  harness.render();
  const chart = harness.charts[0];
  assert.deepEqual(chart.series[0].levels, [30,70]);
  chart.move({time:123,sourceEvent:{}});
  chart.move({time:456});
  assert.deepEqual(moves,[123]);
  harness.unmount();
});

test('derived Binance bars use the UTC calendar boundary and mark untraceable volume pending', () => {
  const jan = Date.UTC(2027, 0, 1)
  const history = [candle('2026-12-30')]
  assert.equal(candleData.binanceChartInterval('3d'), '1d')
  assert.equal(candleData.chartBarEnd(jan - 2 * day, '3d'), jan)
  assert.equal(candleData.chartBarEnd(Date.UTC(2026, 11, 28), '3wk'), jan + 3 * day)
  const rows = candleData.mergeChartKlines(history,[feedBar(jan-day,120),feedBar(jan,110)],'3d')
  assert.equal(rows[0].high,120)
  assert.equal(rows[0].volume,null)
  assert.equal(rows[0].volume_pending,true)
  assert.equal(rows[1].time,'2027-01-01')
  assert.equal(history[0].high,102)
  assert.equal(candleData.withChartPrice(history,'3d',jan,130),history)
  assert.equal(candleData.withChartPrice(history,'3d',jan-1,130)[0].close,130)
})
