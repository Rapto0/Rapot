import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import ts from 'typescript';

export function load(relative, imports = {}, suffix = '') {
  const code = ts.transpileModule(readFileSync(new URL(relative, import.meta.url), 'utf8') + suffix, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const context = vm.createContext({ exports: {}, URLSearchParams, AbortController, require(name) {
    const values = { 'react/jsx-runtime': jsxRuntime, ...imports };
    assert.ok(Object.hasOwn(values, name), `Unexpected import: ${name}`); return values[name];
  } });
  vm.runInContext(code, context); return context.exports;
}
let nextHarness = 0;

export function hooks() {
  const values = []; let index = 0;
  const harness = nextHarness++;
  return { reset: () => { index = 0; }, react: { ...React,
    useState(initial) { const i = index++; if (!(i in values)) values[i] = typeof initial === 'function' ? initial() : initial;
      return [values[i], value => { values[i] = typeof value === 'function' ? value(values[i]) : value; }]; },
    useRef(initial) {
      const i = index++;
      if (!(i in values)) values[i] = { current: initial };
      return values[i];
    },
    useCallback(callback, deps) {
      const i = index++;
      const saved = values[i];
      if (!saved || !saved.deps || !deps || saved.deps.length !== deps.length
        || !deps.every((value, position) => Object.is(value, saved.deps[position]))) {
        values[i] = { callback, deps };
      }
      return values[i].callback;
    },
    useId() { return `:test-${harness}-${index++}:`; },
    useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot(); },
    useMemo: fn => fn(), useEffect: () => {},
  } };
}
export function nodes(element) {
  if (Array.isArray(element)) return element.flatMap(nodes);
  if (!React.isValidElement(element)) return [];
  return [element, ...nodes(element.props.children)];
}
export function text(element) {
  if (Array.isArray(element)) return element.map(text).join('');
  if (React.isValidElement(element)) return text(element.props.children);
  return typeof element === 'string' || typeof element === 'number' ? String(element) : '';
}
export const primitives = {
  'next/link': { default: 'a' },
  '@/components/ui/page-shell': { PageShell: ({ children }) => React.createElement('main', null, children) },
  '@/components/ui/button': { Button: 'button' },
  '@/components/ui/badge': { Badge: 'span' },
  '@/components/ui/kpi-ribbon': {
    KpiRibbon: ({ items }) => React.createElement(
      'div',
      { 'data-kpi-ribbon': true },
      items?.map((item, idx) => React.createElement('div', { key: idx }, item.label, ': ', item.value))
    ),
  },
  '@/components/ui/input': { Input: 'input' },
  '@/components/ui/select': { Select: 'select' },
  '@/lib/utils': { cn: (...values) => values.filter(Boolean).join(' '), getTimeAgo: () => 'az önce' },
};
