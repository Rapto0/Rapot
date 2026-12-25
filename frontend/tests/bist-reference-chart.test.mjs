import assert from 'node:assert/strict';
import test from 'node:test';
import { hooks, load, nodes, text } from './view-harness.mjs';

const path = '../src/components/charts/bist-reference-chart.tsx';
const current = {
  allowed: true, symbol: 'THYAO', scope: 'admin/THYAO/1d',
  catalog: ['THYAO', 'ASELS'], hasCandles: false, loading: false,
};

function selection() {
  const state = hooks();
  const { useBistReference } = load(path, { react: state.react });
  return (overrides = {}) => {
    state.reset();
    return useBistReference({ ...current, ...overrides });
  };
}

test('the reference chart is restricted to authenticated catalog members', () => {
  const render = selection();
  render().select(true);
  for (const override of [
    { allowed: false }, { catalog: undefined }, { catalog: ['ASELS'] },
    { symbol: 'THYAO?para=usd', catalog: ['THYAO?para=usd'] },
  ]) {
    assert.equal(render(override).available, false);
    assert.equal(render(override).external, false);
  }
});

test('reference follows missing history, never hides existing candles automatically, and allows explicit return', () => {
  const render = selection();
  assert.equal(render({ loading: true }).external, false);
  assert.equal(render({ hasCandles: true }).external, false);
  assert.equal(render().external, true);
  assert.equal(render({ hasCandles: true }).external, false);
  render({ hasCandles: true }).select(true);
  assert.equal(render({ hasCandles: true }).external, true);
  assert.equal(render({ hasCandles: true, symbol: 'ASELS', scope: 'admin/ASELS/1d' }).external, false);
  assert.equal(render({ hasCandles: true, scope: 'next-user/THYAO/1d' }).external, false);
  render().select(false);
  assert.equal(render().external, false);
  assert.equal(render({ scope: 'admin/THYAO/1h' }).external, true);
});

test('Endeks24 frame scopes the symbol, keeps source link, and changes only the documented range', () => {
  const state = hooks();
  const { BistReferenceChart } = load(path, { react: state.react });
  const render = (symbol = 'THYAO', hasCandles = false) => {
    state.reset();
    return nodes(BistReferenceChart({ symbol, hasCandles }));
  };
  const frame = tree => tree.find(node => node.type === 'iframe').props;
  for (const [label, range] of [['1 ay', '1a'], ['1 hafta', '1h'], ['3 ay', '3a']]) {
    render().find(node => node.type === 'button' && text(node) === label).props.onClick();
    const tree = render();
    const { src, sandbox, referrerPolicy, loading, width } = frame(tree);
    assert.equal(src, 'https://www.endeks24.com/grafik?kod=THYAO&aralik=' + range + '&para=tl');
    assert.equal(referrerPolicy, 'no-referrer');
    assert.equal(sandbox, 'allow-scripts allow-same-origin');
    assert.equal(loading, 'lazy');
    assert.equal(width, '100%');
    const source = tree.find(node => node.type === 'a').props;
    assert.equal(source.href, 'https://www.endeks24.com/thyao-hisse');
    assert.equal(source.rel, 'noopener noreferrer');
    assert.equal(tree.filter(node => node.props['aria-pressed']).length, 1);
  }
  const before = render().find(node => node.type === 'iframe');
  render().find(node => node.type === 'button' && text(node) === 'Grafiği yenile').props.onClick();
  const after = render().find(node => node.type === 'iframe');
  assert.equal(after.props.src, before.props.src);
  assert.notEqual(after.key, before.key);
  const next = render('ASELS', true);
  assert.match(frame(next).src, /kod=ASELS&/);
  assert.doesNotMatch(text(next), /bulunamadı/);
});
