import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTime } from '../../src/js/core/format.js';

test('formatea segundos con dos dígitos', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(5), '00:05');
  assert.equal(formatTime(59), '00:59');
});

test('formatea minutos completos', () => {
  assert.equal(formatTime(60), '01:00');
  assert.equal(formatTime(180), '03:00');
  assert.equal(formatTime(5999), '99:59');
});

test('no redondea los segundos', () => {
  assert.equal(formatTime(61), '01:01');
  assert.equal(formatTime(125), '02:05');
});
