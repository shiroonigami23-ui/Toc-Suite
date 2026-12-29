# What each command computes

| Step | Method |
|---|---|
| Regex → ε-NFA | Thompson construction |
| ε-NFA / NFA → DFA | subset construction over the declared alphabet plus the symbols used on transitions |
| DFA minimisation | Moore partition refinement; states renumbered in BFS order from the start |
| Language equivalence | product automaton with XOR acceptance; the shortest accepted word is the counterexample |
| Shortest / sample words | breadth-first search, shortest first |
| Grammar classification | right-linear / left-linear (Type 3), single non-terminal on the left (Type 2), non-shortening rules (Type 1), otherwise Type 0 |
| FIRST / FOLLOW / LL(1) | fixed-point computation; a cell with two rules is a conflict |
| Membership and ambiguity | saturating parse counts (0, 1, or "two or more") over all spans, so ε-rules, left recursion and cycles are handled |
| Chomsky normal form | START, DEL, UNIT, useless-symbol removal, TERM, BIN, in that order |

The same code is exercised in the repository by `tests/fa.test.mjs`, `tests/cfg.test.mjs` and the audit suites, which compare it with brute force on thousands of words.
| PDA acceptance | breadth-first search over (state, input position, stack) with a stack-height bound and a configuration cap; honours final-state, empty-stack and both |
| TM run | deterministic single tape, grows both ways with blanks, step limit reported as a timeout |
| Moore / Mealy | Moore prints the initial state's output first; minimisation by partition refinement on outputs; Mealy to Moore makes one state per (state, last output) |
| Transducer comparison | outputs on every input up to a length bound |
