---
name: toc-automata-grammar-checker
description: Exact Theory of Computation answers. Regex to minimal DFA, regex equivalence, NFA determinization, CFG analysis, and running PDAs, Turing machines, Mealy and Moore machines. Use for automata or grammar homework or checking a drawn machine. Needs Node 20+.
---

# Toc-Suite checker

Runs the same engine as the [Toc-Suite](https://github.com/shiroonigami23-ui/toc-suite) web app, headless. Every answer is computed, not guessed: subset construction, Moore minimisation, product-automaton equivalence, saturating parse counts.

No install. Node 20 or newer is the only requirement. All commands print JSON.

```bash
node scripts/toc.mjs regex   "<regex>"  [--alphabet ab] [--accepts w]... [--rejects w]... [--samples N]
node scripts/toc.mjs equiv   "<regex1>" "<regex2>" [--alphabet ab]
node scripts/toc.mjs machine <machine.json> [--accepts w]... [--rejects w]...
node scripts/toc.mjs grammar <file> | --text "S -> a S b | ε"  [--accepts w]... [--rejects w]... [--cnf]
node scripts/toc.mjs pda     <pda.json> [--accepts w]... [--rejects w]... [--max-len N] [--samples N]
node scripts/toc.mjs tm      <tm.json>  [--run w]... [--accepts w]... [--rejects w]... [--max-steps N]
node scripts/toc.mjs mealy   <machine.json> [--run w]... [--expect w=out]... [--minimize] [--to moore --first X] [--same-as other.json]
node scripts/toc.mjs moore   <machine.json> [same options; --to mealy]
```

Exit code 0 means it ran and every check passed. Exit code 2 means an `--accepts` / `--rejects` check failed or two regexes differ. Exit code 1 means the input could not be read (the message is in the JSON `error` field).

## When to use which command

| The user wants to… | Run |
|---|---|
| minimal DFA for a regex, its transition table, shortest and sample words | `regex` |
| know if two regexes describe the same language, with a shortest counterexample | `equiv` |
| test a drawn DFA / NFA / ε-NFA (JSON), get its minimal DFA | `machine` |
| test a pushdown automaton, list the words it accepts shortest first | `pda` |
| run a Turing machine, see the final tape and step count, catch a machine that never halts | `tm` |
| get a Mealy or Moore machine's output, minimise it, convert between the two, or check two transducers agree | `mealy` / `moore` |
| classify a grammar, FIRST/FOLLOW, LL(1) conflicts, ambiguity, CNF, sample strings | `grammar` |

## Regex syntax

Letters and digits are symbols. `+` or `|` is union, `*` is star, `?` is optional, parentheses group, `ε` is the empty string, `∅` is the empty language. Concatenation is implicit: `(a+b)*abb`. `+` is **union**, not "one or more"; write `aa*` for one or more `a`.

Pass the empty word as `""` or `ε`.

## Machine JSON

Same shape the web app stores: `states` with `id`, `initial`, `accepting`; `transitions` with `from`, `to`, `symbol`. A symbol can be a comma list (`"a,b"`), and `ε` marks an epsilon move. See `examples/machine.json`.

## PDA, TM, Mealy and Moore files

JSON in the web app's format (a wrapper with a `machine` field is also accepted). See the files in `examples/`.

- **PDA**: transitions have `from`, `to`, `symbol`, `pop`, `push`; leave a field empty or use `ε` for none. `initialStackSymbol` (default `Z`) and `acceptanceMode` (`FINAL_STATE`, `EMPTY_STACK` or `BOTH`) are read. Input symbols are single characters. The result includes `nondeterministic` and the accepted words up to a length bound.
- **TM**: deterministic single tape, transitions have `read`, `write`, `move` (`L`, `R` or `S`), blank is `blankSymbol` (default `B`). The machine accepts when it enters an accepting state; with no move available it rejects. `--run` prints the final tape and the step count. A machine still running after `--max-steps` (default 200000) is reported with `timeout: true` and exit code 2.
- **Mealy**: output is on each transition (`output`). **Moore**: output is on each state, and the output string **starts with the initial state's output**, so a Moore run on `w` has length `|w|+1`.
- `--same-as other.json` compares two transducers on every input up to a length bound and reports the first difference. Between a Mealy and a Moore machine the Moore initial output is left out, since a Mealy machine cannot print before reading.
- `--to moore --first X` converts Mealy to Moore (`X` is the output printed before any input). `--to mealy` converts Moore to Mealy and drops the initial output.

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
- PDA membership is searched breadth-first with a configuration cap, so a very large or heavily non-deterministic PDA can give a false reject; use a shorter word or check with the web app. TMs are deterministic and single-tape only. Multi-character PDA and Mealy symbols are not supported here.
- `scripts/core/` is a copy of the engine from the repository (`src/core/`); a test fails if the two drift apart.

More detail on the algorithms: `references/algorithms.md`.
