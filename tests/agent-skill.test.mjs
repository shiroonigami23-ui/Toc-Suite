// The agent-skill CLI: output checks, and a guard that its bundled engine copy matches src/core.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'agent-skill/scripts/toc.mjs');
const run = (...args) => {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  let json = null;
  try { json = JSON.parse(r.stdout || r.stderr); } catch { /* leave null */ }
  return { code: r.status, json };
};

test('bundled engine files are identical to src/core', () => {
  for (const f of ['fa.js', 'regex.js', 'cfg.js']) {
    assert.equal(
      readFileSync(path.join(root, 'agent-skill/scripts/core', f), 'utf8'),
      readFileSync(path.join(root, 'src/core', f), 'utf8'),
      `agent-skill/scripts/core/${f} drifted from src/core/${f}; copy it over`,
    );
  }
});

test('regex: (a+b)*abb has a 4-state minimal DFA and the right shortest word', () => {
  const { code, json } = run('regex', '(a+b)*abb', '--accepts', 'aabb', '--rejects', 'abab');
  assert.equal(code, 0);
  assert.equal(json.minimalDfa.states, 4);
  assert.equal(json.minimalDfa.shortestAccepted, 'abb');
  assert.equal(json.allChecksPassed, true);
});

test('regex: a failed check exits 2', () => {
  const { code, json } = run('regex', 'a*', '--accepts', 'b');
  assert.equal(code, 2);
  assert.equal(json.allChecksPassed, false);
});

test('regex: empty word and empty language', () => {
  assert.equal(run('regex', 'a*', '--accepts', '').code, 0);
  const e = run('regex', '∅').json.minimalDfa;
  assert.equal(e.languageEmpty, true);
  assert.equal(e.shortestAccepted, null);
});

test('equiv: equal and different languages', () => {
  const same = run('equiv', '(a+b)*', '(a*b*)*');
  assert.equal(same.code, 0);
  assert.equal(same.json.equivalent, true);
  const diff = run('equiv', 'a*', 'aa*');
  assert.equal(diff.code, 2);
  assert.equal(diff.json.equivalent, false);
  assert.equal(diff.json.counterexample, 'ε');
  assert.equal(diff.json.acceptedOnlyBy, 'a*');
});

test('machine: NFA for "ends in ab" determinizes to 3 states', () => {
  const { code, json } = run('machine', path.join(root, 'agent-skill/examples/machine.json'), '--accepts', 'aab', '--rejects', 'aba');
  assert.equal(code, 0);
  assert.equal(json.minimalDfa.states, 3);
  assert.deepEqual(json.structuralIssues, []);
});

test('grammar: a^n b^n is LL(1), regular-free, and membership is exact', () => {
  const { code, json } = run('grammar', '--text', 'S -> a S b | ε', '--accepts', 'aabb', '--rejects', 'aab');
  assert.equal(code, 0);
  assert.equal(json.classification.type, 2);
  assert.equal(json.ll1, true);
  assert.equal(json.checks.find(c => c.word === 'aabb').ambiguous, false);
});

test('grammar: S -> SS | ... is reported ambiguous and not LL(1)', () => {
  const { json } = run('grammar', path.join(root, 'agent-skill/examples/balanced.txt'), '--accepts', 'aabb');
  assert.equal(json.ll1, false);
  assert.equal(json.checks[0].ambiguous, true);
});

test('bad input exits 1 with a message', () => {
  const r = run('regex', 'a+');
  assert.equal(r.code, 1);
  assert.match(r.json.error, /Missing operand/);
});
