#!/usr/bin/env node
// toc.mjs — exact Theory of Computation answers from the command line (Node >= 20, no install).
// Prints JSON. Exit 0 = ran, 1 = bad input, 2 = a check you asked for failed (--expect / not equivalent).
import { readFileSync } from 'node:fs';
import * as FA from './core/fa.js';
import * as RX from './core/regex.js';
import * as CFG from './core/cfg.js';

const USAGE = `toc.mjs — exact automata and grammar answers

  node toc.mjs regex   "<regex>" [--alphabet ab] [--accepts w]... [--rejects w]... [--samples N]
  node toc.mjs equiv   "<regex1>" "<regex2>" [--alphabet ab]
  node toc.mjs machine <machine.json> [--accepts w]... [--rejects w]... [--samples N]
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
