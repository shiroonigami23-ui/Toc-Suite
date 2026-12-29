#!/usr/bin/env node
// toc.mjs — exact Theory of Computation answers from the command line (Node >= 20, no install).
// Prints JSON. Exit 0 = ran, 1 = bad input, 2 = a check you asked for failed (--expect / not equivalent).
import { readFileSync } from 'node:fs';
import * as FA from './core/fa.js';
import * as RX from './core/regex.js';
import * as CFG from './core/cfg.js';
import { pdaAccepts, tmRun, transduce, allWords, lengthFor } from './core/build/sim.js';
import { minimizeTransducer, mealyToMoore } from './core/build/mm.js';

const USAGE = `toc.mjs — exact automata and grammar answers

  node toc.mjs regex   "<regex>" [--alphabet ab] [--accepts w]... [--rejects w]... [--samples N]
  node toc.mjs equiv   "<regex1>" "<regex2>" [--alphabet ab]
  node toc.mjs machine <machine.json> [--accepts w]... [--rejects w]... [--samples N]
  node toc.mjs pda     <pda.json> [--accepts w]... [--rejects w]... [--max-len N] [--samples N]
  node toc.mjs tm      <tm.json>  [--run w]... [--accepts w]... [--rejects w]... [--max-steps N] [--alphabet ab]
  node toc.mjs mealy   <machine.json> [--run w]... [--expect w=out]... [--minimize] [--to moore --first X] [--same-as other.json]
  node toc.mjs moore   <machine.json> (same options as mealy; --to mealy)
  node toc.mjs grammar <grammar.txt | --text "S -> a S b | ε"> [--accepts w]... [--rejects w]... [--cnf] [--samples N] [--max-len N]

Regex syntax: letters/digits, + or | union, * star, ? optional, ( ), ε empty string, ∅ empty language.
Pass the empty word as "" or ε. Exit code 2 when an --accepts/--rejects check fails or the regexes differ.`;

const out = (o, code = 0) => { console.log(JSON.stringify(o, null, 2)); process.exit(code); };
const fail = (msg) => { console.error(JSON.stringify({ error: msg })); process.exit(1); };

function parseArgs(argv) {
  const pos = [], opt = { accepts: [], rejects: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--accepts' || a === '--rejects') opt[a.slice(2)].push(argv[++i] ?? '');
    else if (a === '--alphabet') opt.alphabet = [...(argv[++i] ?? '')];
    else if (a === '--samples') opt.samples = Number(argv[++i]);
    else if (a === '--max-len') opt.maxLen = Number(argv[++i]);
    else if (a === '--run') (opt.run ??= []).push(argv[++i] ?? '');
    else if (a === '--expect') (opt.expect ??= []).push(argv[++i] ?? '');
    else if (a === '--max-steps') opt.maxSteps = Number(argv[++i]);
    else if (a === '--to') opt.to = argv[++i];
    else if (a === '--first') opt.first = argv[++i];
    else if (a === '--same-as') opt.sameAs = argv[++i];
    else if (a === '--minimize') opt.minimize = true;
    else if (a === '--text') opt.text = argv[++i];
    else if (a === '--cnf') opt.cnf = true;
    else if (a === '-h' || a === '--help') { console.log(USAGE); process.exit(0); }
    else pos.push(a);
  }
  return opt.pos = pos, opt;
}

const wordLabel = (w) => { const s = Array.isArray(w) ? w.join('') : w; return s === '' ? 'ε' : s; };

function dfaReport(dfa, opt) {
  const table = dfa.delta.map((row, q) => ({
    state: q, start: q === dfa.start, accepting: !!dfa.accept[q],
    on: Object.fromEntries(dfa.alphabet.map((a, j) => [a, row[j]])),
  }));
  const dead = FA.deadStates(dfa);
  const rep = {
    alphabet: dfa.alphabet,
    states: dfa.delta.length,
    deadStates: dead.map((d, q) => (d ? q : -1)).filter(q => q >= 0),
    languageEmpty: FA.isEmpty(dfa),
    shortestAccepted: FA.isEmpty(dfa) ? null : wordLabel(FA.shortestAccepted(dfa).join('')),
    table,
  };
  const n = opt.samples ?? 8;
  rep.acceptedSamples = FA.sampleWords(dfa, { limit: n, maxLen: 8 }).map(wordLabel);
  rep.rejectedSamples = FA.sampleWords(dfa, { limit: n, maxLen: 8, accepted: false }).map(wordLabel);
  return rep;
}

function checks(member, opt) {
  const results = [];
  for (const w of opt.accepts) results.push({ word: wordLabel(w), expected: 'accept', got: member(w) ? 'accept' : 'reject' });
  for (const w of opt.rejects) results.push({ word: wordLabel(w), expected: 'reject', got: member(w) ? 'accept' : 'reject' });
  results.forEach(r => { r.ok = r.expected === r.got; });
  return results;
}

const [cmd, ...rest] = process.argv.slice(2);
if (!cmd || cmd === '-h' || cmd === '--help') { console.log(USAGE); process.exit(cmd ? 0 : 1); }
const opt = parseArgs(rest);

const eps = (w) => (w === 'ε' || w === 'eps' ? '' : w);
function loadMachine(path) {
  const j = JSON.parse(readFileSync(path, 'utf8'));
  const m = j.machine ?? j;
  m.type = String(m.type ?? j.type ?? '').toUpperCase();
  if (!Array.isArray(m.states) || !Array.isArray(m.transitions)) throw new Error('machine JSON needs "states" and "transitions"');
  if (!m.states.some(s => s.initial)) throw new Error('no initial state is marked');
  return m;
}

/** Enumerate words in shortlex order, return the first `limit` accepted by `member`. */
function enumerate(alphabet, maxLen, limit, member) {
  const out = [];
  for (const w of allWords(alphabet, maxLen)) {
    if (member(w.join(''))) { out.push(w.join('') || 'ε'); if (out.length >= limit) break; }
  }
  return out;
}

function pdaCommand() {
  const m = loadMachine(opt.pos[0]);
  const alphabet = [...new Set(m.transitions.map(t => String(t.symbol ?? '')).filter(x => x && !['ε', 'eps', 'λ'].includes(x)))].sort();
  const member = (w) => pdaAccepts(m, w);
  const res = checks((w) => member(eps(w)), opt);
  const maxLen = opt.maxLen ?? lengthFor(Math.max(1, alphabet.length), 4000, 12);
  const nondeterministic = (() => {
    const e = (x) => !x || ['ε', 'eps', 'λ'].includes(x);
    const clash = (x, y) => e(x) || e(y) || x === y;
    for (const t of m.transitions) for (const u of m.transitions) {
      if (t === u || t.from !== u.from) continue;
      if (clash(t.symbol, u.symbol) && clash(t.pop, u.pop)) return true;
    }
    return false;
  })();
  out({
    type: 'PDA', acceptanceMode: String(m.acceptanceMode || 'FINAL_STATE').toUpperCase(), initialStack: m.initialStackSymbol || 'Z',
    states: m.states.length, transitions: m.transitions.length, inputAlphabet: alphabet,
    nondeterministic: nondeterministic,
    acceptedWords: { upToLength: maxLen, shortestFirst: enumerate(alphabet, maxLen, opt.samples ?? 12, member) },
    checks: res, allChecksPassed: res.every(r => r.ok),
  }, res.every(r => r.ok) ? 0 : 2);
}

function tmCommand() {
  const m = loadMachine(opt.pos[0]);
  const blank = m.blankSymbol || 'B';
  const maxSteps = opt.maxSteps ?? 200000;
  const runs = (opt.run ?? []).map(w => {
    const r = tmRun(m, eps(w), maxSteps);
    return { input: wordLabel(w), accepted: r.accepted, finalTape: r.tape === '' ? '(blank)' : r.tape, steps: r.steps, ...(r.timeout ? { timeout: true } : {}) };
  });
  const res = checks((w) => tmRun(m, eps(w), maxSteps).accepted, opt);
  const alphabet = (opt.alphabet ?? m.inputAlphabet ?? m.alphabet
    ?? [...new Set(m.transitions.map(t => t.read))].filter(x => /^[a-z0-9]$/.test(x)).sort()).filter(x => x !== blank);
  const maxLen = opt.maxLen ?? lengthFor(Math.max(1, alphabet.length), 3000, 10);
  const member = (w) => tmRun(m, w, 20000).accepted === true;
  const sorted = [...m.transitions];
  const dupes = new Set(); let deterministic = true;
  for (const t of sorted) { const k = t.from + '|' + t.read; if (dupes.has(k)) deterministic = false; dupes.add(k); }
  out({
    type: 'TM', blank, states: m.states.length, transitions: m.transitions.length,
    deterministic, inputAlphabet: alphabet,
    acceptedWords: { upToLength: maxLen, shortestFirst: enumerate(alphabet, maxLen, opt.samples ?? 12, member) },
    runs, checks: res, allChecksPassed: res.every(r => r.ok) && !runs.some(r => r.timeout),
  }, res.every(r => r.ok) && !runs.some(r => r.timeout) ? 0 : 2);
}

function transducerCommand(kind) {
  const m = loadMachine(opt.pos[0]);
  if (m.type !== kind) throw new Error(`file is a ${m.type || 'machine of unknown type'}, but you ran "${cmd}"`);
  const alphabet = m.alphabet ?? [...new Set(m.transitions.map(t => t.symbol))].sort();
  m.alphabet = alphabet;
  const runs = (opt.run ?? []).map(w => ({ input: wordLabel(w), output: transduce(m, eps(w)) }));
  const exp = (opt.expect ?? []).map(e => {
    const i = e.indexOf('=');
    const w = e.slice(0, i), want = e.slice(i + 1);
    const got = transduce(m, eps(w));
    return { input: wordLabel(w), expected: want === '' ? 'ε' : want, got: got === null ? 'undefined (missing transition)' : (got === '' ? 'ε' : got), ok: got === want };
  });
  const rep = {
    type: kind, states: m.states.length, alphabet,
    complete: m.states.every(s => alphabet.every(a => m.transitions.some(t => t.from === s.id && t.symbol === a))),
    runs, expectations: exp,
  };
  if (opt.minimize) {
    const mm = minimizeTransducer(m);
    rep.minimized = { states: mm.states.length, before: m.states.length, machine: mm };
  }
  if (opt.to) {
    if (opt.to === 'moore' && kind === 'MEALY') {
      const mo = mealyToMoore(m, opt.first ?? '0');
      rep.converted = { to: 'MOORE', note: `the Moore machine prints "${opt.first ?? '0'}" before reading anything (λ(q0)); set it with --first`, states: mo.states.length, machine: mo };
    } else if (opt.to === 'mealy' && kind === 'MOORE') {
      const st = new Map(m.states.map(s => [s.id, s]));
      const me = { ...m, type: 'MEALY', states: m.states.map(({ output, ...s }) => s), transitions: m.transitions.map(t => ({ ...t, output: st.get(t.to).output ?? '' })) };
      const init = m.states.find(s => s.initial).output ?? '';
      rep.converted = { to: 'MEALY', note: `a Mealy machine cannot print before reading; the Moore machine's first output "${init}" is dropped, so outputs match for every non-empty input`, states: me.states.length, machine: me };
    } else fail(`--to ${opt.to} does not apply to a ${kind} machine`);
  }
  let same = true;
  if (opt.sameAs) {
    const o = loadMachine(opt.sameAs);
    o.alphabet = o.alphabet ?? alphabet;
    // Moore prints λ(q0) before reading; a Mealy machine cannot. Across types, compare without that first output.
    const lead = (x) => (x.type === 'MOORE' ? String(x.states.find(q => q.initial).output ?? '') : '');
    const cross = o.type !== m.type;
    const run = (x, w) => { const r = transduce(x, w); return r !== null && cross ? r.slice(lead(x).length) : r; };
    const L = opt.maxLen ?? lengthFor(Math.max(1, alphabet.length), 20000, 14);
    let diff = null, checked = 0;
    for (const w of allWords(alphabet, L)) {
      checked++;
      const a = run(m, w), b = run(o, w);
      if (a !== b) { diff = { input: wordLabel(w.join('')), a, b }; break; }
    }
    same = diff === null;
    rep.sameAs = { other: opt.sameAs, comparedInputs: checked, upToLength: L, identicalOutputs: same, firstDifference: diff, ...(cross ? { note: "Moore's initial output λ(q0) was left out of the comparison, since a Mealy machine cannot print before reading" } : {}) };
  }
  const ok = exp.every(e => e.ok) && same;
  rep.allChecksPassed = ok;
  out(rep, ok ? 0 : 2);
}

if (cmd === 'pda') { try { pdaCommand(); } catch (e) { fail(e.message); } }
if (cmd === 'tm') { try { tmCommand(); } catch (e) { fail(e.message); } }
if (cmd === 'mealy' || cmd === 'moore') { try { transducerCommand(cmd.toUpperCase()); } catch (e) { fail(e.message); } }

try {
  if (cmd === 'regex') {
    if (!opt.pos[0] && opt.pos[0] !== '') fail('give a regular expression');
    const dfa = RX.regexToDfa(opt.pos[0], opt.alphabet);
    const res = checks((w) => FA.accepts(dfa, w === 'ε' ? '' : w), opt);
    out({ regex: opt.pos[0], minimalDfa: dfaReport(dfa, opt), checks: res, allChecksPassed: res.every(r => r.ok) }, res.every(r => r.ok) ? 0 : 2);
  } else if (cmd === 'equiv') {
    if (opt.pos.length < 2) fail('give two regular expressions');
    const alpha = [...new Set([...(opt.alphabet ?? []), ...RX.regexToEnfa(opt.pos[0]).alphabet, ...RX.regexToEnfa(opt.pos[1]).alphabet])].sort();
    const a = RX.regexToDfa(opt.pos[0], alpha), b = RX.regexToDfa(opt.pos[1], alpha);
    const c = FA.compare(a, b);
    out({
      a: opt.pos[0], b: opt.pos[1], alphabet: alpha, minimalStates: [a.delta.length, b.delta.length],
      equivalent: c.equivalent,
      counterexample: c.equivalent ? null : wordLabel(c.counterexample),
      acceptedOnlyBy: c.equivalent ? null : (c.acceptedBy === 'a' ? opt.pos[0] : opt.pos[1]),
    }, c.equivalent ? 0 : 2);
  } else if (cmd === 'machine') {
    if (!opt.pos[0]) fail('give a machine.json path');
    const machine = JSON.parse(readFileSync(opt.pos[0], 'utf8'));
    const issues = FA.structuralIssues(machine);
    const dfa = FA.toMinimalDfa(machine);
    const res = checks((w) => FA.accepts(dfa, w === 'ε' ? '' : w), opt);
    out({
      machineType: machine.type ?? 'unspecified', drawnStates: (machine.states || []).length,
      structuralIssues: issues.map(i => ({ kind: i.kind, message: i.message })),
      minimalDfa: dfaReport(dfa, opt), checks: res, allChecksPassed: res.every(r => r.ok),
    }, res.every(r => r.ok) ? 0 : 2);
  } else if (cmd === 'grammar') {
    const text = opt.text ?? (opt.pos[0] ? readFileSync(opt.pos[0], 'utf8') : null);
    if (!text) fail('give a grammar file or --text "S -> a S b | ε"');
    const p = CFG.parseGrammar(text);
    if (!p.ok) fail(p.errors.join(' '));
    const g = p.grammar;
    const an = CFG.analyse(g);
    const rep = {
      start: g.start, nonterminals: g.nonterminals, terminals: g.terminals, rules: g.rules.map(CFG.ruleStr),
      warnings: p.warnings, classification: an.classification,
      emptyLanguage: an.emptyLanguage, useless: an.useless, leftRecursive: an.leftRecursive,
      nullable: [...an.nullable],
    };
    if (g.isCfg) {
      rep.ll1 = an.ll1;
      rep.ll1Conflicts = an.conflicts;
      rep.first = Object.fromEntries([...an.FIRST].map(([k, v]) => [k, [...v]]));
      rep.follow = Object.fromEntries([...an.FOLLOW].map(([k, v]) => [k, [...v]]));
      rep.samples = CFG.sampleStrings(g, opt.maxLen ?? 6, opt.samples ?? 12).map(wordLabel);
      if (opt.cnf) {
        const cnf = CFG.toCnf(g);
        rep.chomskyNormalForm = { rules: cnf.grammar.rules.map(CFG.ruleStr), steps: cnf.steps.map(s => s.title) };
      }
    }
    const res = [];
    for (const [list, want] of [[opt.accepts, 'accept'], [opt.rejects, 'reject']]) {
      for (const w of list) {
        const toks = CFG.tokenize(g, w === 'ε' ? '' : w);
        if (!toks) { res.push({ word: wordLabel(w), expected: want, got: 'not over this grammar', ok: false }); continue; }
        const pt = g.isCfg ? CFG.parseTrees(g, toks, 2) : { accepted: CFG.accepts(g, toks), count: 0 };
        res.push({ word: wordLabel(w), expected: want, got: pt.accepted ? 'accept' : 'reject', ok: (pt.accepted ? 'accept' : 'reject') === want, ambiguous: pt.accepted ? pt.count > 1 : undefined });
      }
    }
    rep.checks = res; rep.allChecksPassed = res.every(r => r.ok);
    out(rep, rep.allChecksPassed ? 0 : 2);
  } else fail(`unknown command "${cmd}"`);
} catch (e) {
  fail(e.message);
}
