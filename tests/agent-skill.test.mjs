// The agent-skill CLI: output checks, and a guard that its bundled engine copy matches src/core.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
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
  for (const f of ['fa.js', 'regex.js', 'cfg.js', 'build/sim.js', 'build/mm.js']) {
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

const ex = (f) => path.join(root, 'agent-skill/examples', f);

test('pda: a^n b^n accepts, rejects and lists words shortest first', () => {
  const { code, json } = run('pda', ex('pda_an_bn.json'), '--accepts', 'aabb', '--accepts', '', '--rejects', 'aab', '--rejects', 'ba');
  assert.equal(code, 0);
  assert.deepEqual(json.acceptedWords.shortestFirst.slice(0, 3), ['ε', 'ab', 'aabb']);
  assert.equal(json.acceptanceMode, 'FINAL_STATE');
});

test('pda: a wrong expectation exits 2', () => {
  assert.equal(run('pda', ex('pda_an_bn.json'), '--accepts', 'aab').code, 2);
});

test('tm: binary incrementer shows the final tape', () => {
  const { code, json } = run('tm', ex('tm_incrementer.json'), '--run', '1011', '--run', '111');
  assert.equal(code, 0);
  assert.equal(json.runs[0].finalTape, '1100');
  assert.equal(json.runs[1].finalTape, '1000');
  assert.equal(json.deterministic, true);
  assert.ok(!json.inputAlphabet.includes('B'));
});

test('tm: a machine that never halts is reported as a timeout, exit 2', () => {
  const loop = path.join(root, 'tests/.tmp-loop-tm.json');
  writeFileSync(loop, JSON.stringify({ type: 'TM', blankSymbol: 'B', states: [{ id: 'q0', initial: true }], transitions: [{ from: 'q0', to: 'q0', read: 'B', write: 'B', move: 'R' }] }));
  try {
    const { code, json } = run('tm', loop, '--run', '', '--max-steps', '500');
    assert.equal(code, 2);
    assert.equal(json.runs[0].timeout, true);
  } finally { rmSync(loop, { force: true }); }
});

test('mealy: outputs, expectations, minimise and Mealy -> Moore', () => {
  const { code, json } = run('mealy', ex('mealy_detect_10.json'), '--run', '1010', '--expect', '10=01', '--to', 'moore', '--first', '0');
  assert.equal(code, 0);
  assert.equal(json.runs[0].output, '0101');
  assert.equal(json.converted.to, 'MOORE');
});

test('moore: output includes the initial state output', () => {
  const { json } = run('moore', ex('moore_detect_10.json'), '--run', '1010', '--expect', '1010=00101');
  assert.equal(json.runs[0].output, '00101');
  assert.equal(json.allChecksPassed, true);
});

test('mealy vs moore: equivalent after leaving out the Moore initial output', () => {
  const same = run('mealy', ex('mealy_detect_10.json'), '--same-as', ex('moore_detect_10.json'));
  assert.equal(same.code, 0);
  assert.equal(same.json.sameAs.identicalOutputs, true);
});

test('mealy: machine type must match the command', () => {
  const r = run('mealy', ex('moore_detect_10.json'));
  assert.equal(r.code, 1);
  assert.match(r.json.error, /MOORE/);
});
