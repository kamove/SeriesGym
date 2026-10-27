import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../../src/css/tokens.css', import.meta.url), 'utf8');

function parseBlock(selector) {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `No se encontró el bloque ${selector}`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const body = css.slice(open + 1, close);
  const variables = {};
  for (const line of body.split('\n')) {
    const match = line.match(/--([a-z-]+):\s*(#[0-9a-f]{3,6})\s*;/i);
    if (match) variables[match[1]] = match[2];
  }
  return variables;
}

const themes = {
  dark: parseBlock('[data-theme="dark"]'),
  light: parseBlock('[data-theme="light"]'),
};

function channels(hex) {
  let value = hex.replace('#', '');
  if (value.length === 3) {
    value = value
      .split('')
      .map((char) => char + char)
      .join('');
  }
  return [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255);
}

function luminance(hex) {
  const [r, g, b] = channels(hex).map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const TEXT_PAIRS = [
  ['text', 'bg'],
  ['text', 'panel'],
  ['text-muted', 'panel'],
  ['primary', 'panel'],
  ['primary', 'bg'],
  ['on-primary', 'primary-strong'],
  ['on-primary', 'primary-dark'],
  ['on-success', 'success'],
  ['on-rest', 'rest'],
  ['rest', 'panel'],
  ['rest', 'bg'],
  ['danger', 'panel'],
  ['on-danger', 'danger'],
];

const UI_PAIRS = [
  ['border-strong', 'panel'],
  ['border-strong', 'bg'],
  ['primary', 'bg'],
];

for (const [theme, variables] of Object.entries(themes)) {
  test(`la paleta ${theme} tiene contraste AA en textos`, () => {
    for (const [foreground, background] of TEXT_PAIRS) {
      const value = contrast(variables[foreground], variables[background]);
      assert.ok(
        value >= 4.5,
        `${theme}: --${foreground} sobre --${background} = ${value.toFixed(2)}:1 (mínimo 4.5)`,
      );
    }
  });

  test(`la paleta ${theme} distingue los controles (3:1)`, () => {
    for (const [foreground, background] of UI_PAIRS) {
      const value = contrast(variables[foreground], variables[background]);
      assert.ok(
        value >= 3,
        `${theme}: --${foreground} sobre --${background} = ${value.toFixed(2)}:1 (mínimo 3)`,
      );
    }
  });
}
