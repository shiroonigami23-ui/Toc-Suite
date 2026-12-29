---
name: toc-automata-grammar-checker
description: Exact Theory of Computation answers. Minimal DFA from a regex, regex equivalence with a counterexample, NFA/ε-NFA determinization, CFG analysis (type, FIRST/FOLLOW, LL(1), ambiguity, CNF, membership). Use for automata or grammar homework, checking a drawn machine, or comparing two regular expressions. Needs Node 20+.
---

# Toc-Suite checker

Runs the same engine as the [Toc-Suite](https://github.com/shiroonigami23-ui/toc-suite) web app, headless. Every answer is computed, not guessed: subset construction, Moore minimisation, product-automaton equivalence, saturating parse counts.

No install. Node 20 or newer is the only requirement. All commands print JSON.

```bash
node scripts/toc.mjs regex   "<regex>"  [--alphabet ab] [--accepts w]... [--rejects w]... [--samples N]
node scripts/toc.mjs equiv   "<regex1>" "<regex2>" [--alphabet ab]
node scripts/toc.mjs machine <machine.json> [--accepts w]... [--rejects w]...
node scripts/toc.mjs grammar <file> | --text "S -> a S b | ε"  [--accepts w]... [--rejects w]... [--cnf]
```

Exit code 0 means it ran and every check passed. Exit code 2 means an `--accepts` / `--rejects` check failed or two regexes differ. Exit code 1 means the input could not be read (the message is in the JSON `error` field).

## When to use which command

| The user wants to… | Run |
|---|---|
| minimal DFA for a regex, its transition table, shortest and sample words | `regex` |
| know if two regexes describe the same language, with a shortest counterexample | `equiv` |
| test a drawn DFA / NFA / ε-NFA (JSON), get its minimal DFA | `machine` |
| classify a grammar, FIRST/FOLLOW, LL(1) conflicts, ambiguity, CNF, sample strings | `grammar` |

## Regex syntax

Letters and digits are symbols. `+` or `|` is union, `*` is star, `?` is optional, parentheses group, `ε` is the empty string, `∅` is the empty language. Concatenation is implicit: `(a+b)*abb`. `+` is **union**, not "one or more"; write `aa*` for one or more `a`.

Pass the empty word as `""` or `ε`.

## Machine JSON

Same shape the web app stores: `states` with `id`, `initial`, `accepting`; `transitions` with `from`, `to`, `symbol`. A symbol can be a comma list (`"a,b"`), and `ε` marks an epsilon move. See `examples/machine.json`.

## Grammar syntax

One rule per line, `A -> x y | z`, with `->`, `→` or `::=`. Capital letters are non-terminals; `ε` is the empty string. Spaces separate multi-character symbols. See `examples/balanced.txt`.

`--accepts` reports whether a word is derivable and whether it has **two or more parse trees** (`"ambiguous": true`). `ll1: false` with the conflicting cells listed means no predictive parser exists for the grammar as written.

## Reading the result

- Quote `states`, `table`, `counterexample` and `ambiguous` as computed. Do not re-derive them by hand.
- State numbers are in BFS order from the start state, so they will not match a textbook drawing; the language is what matches.
- `minimalDfa` is **complete** (it keeps a dead state if there is one, listed in `deadStates`). A textbook drawing usually omits it.
- Words in `acceptedSamples` / `rejectedSamples` are shortest first.

## Limits

- Regex and finite-automaton commands are exact for any size that fits in memory.
- Grammar membership is exact for any context-free grammar (ε-rules, left recursion and cycles included). Grammars with more than one symbol on a left side are classified (Type 0 or 1) but not parsed.
- Pushdown automata, Turing machines and Mealy/Moore machines are not covered by this CLI; the web app handles them.
- `scripts/core/` is a copy of the engine from the repository (`src/core/`); a test fails if the two drift apart.

More detail on the algorithms: `references/algorithms.md`.
