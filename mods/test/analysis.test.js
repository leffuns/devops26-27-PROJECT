// Tests voor de regels in src/analysis.js en src/validate.js.
// Draaien (geen database nodig):  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findIssues, sortByRequirements, wouldCreateCycle } from '../src/analysis.js';
import { HttpError, parseMod } from '../src/validate.js';

// Kleine helper om testmods te maken.
const mod = (id, extra = {}) => ({ id, name: `mod${id}`, is_active: true, load_order: id, requires: [], conflicts: [], ...extra });

test('geen problemen als alles klopt', () => {
  const mods = [mod(1), mod(2, { requires: [1] })];
  assert.deepEqual(findIssues(mods), []);
});

test('vereiste die uit staat geeft "missing"', () => {
  const mods = [mod(1, { is_active: false }), mod(2, { requires: [1] })];
  assert.deepEqual(findIssues(mods), [{ type: 'missing', severity: 'error', modId: 2, otherId: 1 }]);
});

test('een mod die zelf uit staat, geeft geen problemen', () => {
  const mods = [mod(1, { is_active: false }), mod(2, { requires: [1], is_active: false })];
  assert.deepEqual(findIssues(mods), []);
});

test('vereiste die later laadt geeft "order"', () => {
  const mods = [mod(1, { requires: [2] }), mod(2)];
  assert.deepEqual(findIssues(mods), [{ type: 'order', severity: 'warning', modId: 1, otherId: 2 }]);
});

test('conflict wordt maar één keer gemeld, en alleen als beide aan staan', () => {
  const both = [mod(1, { conflicts: [2] }), mod(2, { conflicts: [1] })];
  assert.equal(findIssues(both).length, 1);
  const oneOff = [mod(1, { conflicts: [2] }), mod(2, { conflicts: [1], is_active: false })];
  assert.deepEqual(findIssues(oneOff), []);
});

test('fouten komen vóór waarschuwingen', () => {
  const mods = [mod(1, { requires: [2] }), mod(2), mod(3, { requires: [4] }), mod(4, { is_active: false })];
  assert.deepEqual(findIssues(mods).map((issue) => issue.type), ['missing', 'order']);
});

test('kringloop herkennen', () => {
  const edges = [[1, 2], [2, 3]]; // 1 vereist 2, 2 vereist 3
  assert.equal(wouldCreateCycle(3, [1], edges), true); // 3 -> 1 -> 2 -> 3
  assert.equal(wouldCreateCycle(2, [1], edges), true); // 2 -> 1 -> 2
  assert.equal(wouldCreateCycle(4, [1], edges), false);
  assert.equal(wouldCreateCycle(1, [3], edges), false); // oude vereisten van 1 tellen niet mee
});

test('automatisch sorteren zet vereisten eerst en laat de rest staan', () => {
  const mods = [mod(1, { requires: [3] }), mod(2), mod(3), mod(4)];
  assert.deepEqual(sortByRequirements(mods), [2, 3, 1, 4]);
});

test('automatisch sorteren verandert niets aan een geldige volgorde', () => {
  const mods = [mod(1), mod(2, { requires: [1] }), mod(3, { requires: [1, 2] })];
  assert.deepEqual(sortByRequirements(mods), [1, 2, 3]);
});

test('automatisch sorteren blijft niet hangen bij een kringloop', () => {
  const mods = [mod(1, { requires: [2] }), mod(2, { requires: [1] })];
  assert.equal(sortByRequirements(mods).length, 2);
});

test('parseMod maakt invoer netjes', () => {
  const result = parseMod({ name: '  SkyUI ', category: 'Interface', plugin: 'SkyUI_SE.esp', requires: [1, 1] });
  assert.equal(result.name, 'SkyUI');
  assert.deepEqual(result.requires, [1]);
  assert.equal(result.is_active, true);
});

test('parseMod weigert foute velden', () => {
  assert.throws(
    () => parseMod({ name: '', category: 'Bestaat niet', plugin: 'mod.zip', nexus_url: 'javascript:alert(1)' }),
    (error) => error instanceof HttpError
      && error.status === 400
      && ['name', 'category', 'plugin', 'nexus_url'].every((field) => field in error.fields),
  );
});
