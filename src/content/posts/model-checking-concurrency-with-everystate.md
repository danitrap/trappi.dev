---
title: "Model Checking Concurrency Bugs Before Writing Code with TLA+ and everystate"
excerpt: "Use TLA+ and everystate to catch race conditions, prove safety and liveness, and run formal checks locally without a JVM."
date: 2026-12-19
tags:
  - formal-verification
  - tla-plus
  - everystate
  - concurrency
lang: en
draft: false
---

Concurrency bugs often pass unit tests and code review. Two requests arrive in the right order during testing, and the build stays green. In production, the steps interleave and corrupt state.

TLA+ finds these bugs before you write application code. You describe the system as states and atomic actions, then a model checker explores every reachable interleaving.

Historically, running TLC required a Java runtime and manual `.jar` setup. **[everystate](https://github.com/mattzcarey/everystate)** (`everystate@0.4.13`) removes that friction. It is a TLC-compatible TLA+ model checker written in Rust with prebuilt native binaries and a WebAssembly build.

## The Concurrency Problem

Consider a wallet service with one shared account balance. The account starts with `100`. Two workers (`w1` and `w2`) receive a debit request of `70` at the same time.

A common backend implementation splits the operation into two steps:

1. Read the current balance and check that `balance >= 70`.
2. Subtract `70` from the balance and mark the request as committed.

Each step looks safe in isolation. Together, they allow an overdraft when both workers pass step 1 before either worker runs step 2.

## Installing `everystate` Without a JVM

You can install `everystate` as a native binary or run it through npm:

```sh
npm install -g everystate
# or
brew install mattzcarey/tap/everystate
# or
cargo install --locked everystate
```

You can also run it inside a Node project with `npx everystate`. No Java installation is required.

## Step 1: Model the Buggy Check-Then-Act Flow

Create `WalletNaive.tla` to model the two-step debit flow. Each worker starts in `"idle"`, moves to `"checked"` or `"rejected"`, and then commits the debit.

```tla
---- MODULE WalletNaive ----
EXTENDS Integers

CONSTANTS Workers, InitialBalance, Amount
VARIABLES balance, debited, pc

vars == <<balance, debited, pc>>

Init ==
    /\ balance = InitialBalance
    /\ debited = 0
    /\ pc = [w \in Workers |-> "idle"]

CheckBalance(w) ==
    /\ pc[w] = "idle"
    /\ IF balance >= Amount
       THEN pc' = [pc EXCEPT ![w] = "checked"]
       ELSE pc' = [pc EXCEPT ![w] = "rejected"]
    /\ UNCHANGED <<balance, debited>>

Debit(w) ==
    /\ pc[w] = "checked"
    /\ balance' = balance - Amount
    /\ debited' = debited + Amount
    /\ pc' = [pc EXCEPT ![w] = "committed"]

Done ==
    /\ \A w \in Workers : pc[w] \in {"committed", "rejected"}
    /\ UNCHANGED vars

Next ==
    \/ \E w \in Workers : CheckBalance(w) \/ Debit(w)
    \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
    /\ balance \in Int
    /\ debited \in Nat
    /\ pc \in [Workers -> {"idle", "checked", "committed", "rejected"}]

NonNegativeBalance == balance >= 0
Conservation == balance + debited = InitialBalance
====
```

Create `WalletNaive.cfg` to assign concrete constants and declare three safety invariants:

```text
SPECIFICATION Spec
CONSTANTS
    Workers = {"w1", "w2"}
    InitialBalance = 100
    Amount = 70
INVARIANT TypeOK
INVARIANT NonNegativeBalance
INVARIANT Conservation
```

Run `everystate` on the specification:

```sh
npx everystate WalletNaive.tla
```

`everystate` uses breadth-first search, so it prints the shortest failing execution trace and exits with status `12`:

```text
Error: Invariant NonNegativeBalance is violated.
Error: The behavior up to this point is:
State 1: <Initial predicate>
/\ balance = 100
/\ debited = 0
/\ pc = [w1 |-> "idle", w2 |-> "idle"]

State 2: <CheckBalance("w1") line 15, col 5 to line 19, col 37 of module WalletNaive>
/\ balance = 100
/\ debited = 0
/\ pc = [w1 |-> "checked", w2 |-> "idle"]

State 3: <CheckBalance("w2") line 15, col 5 to line 19, col 37 of module WalletNaive>
/\ balance = 100
/\ debited = 0
/\ pc = [w1 |-> "checked", w2 |-> "checked"]

State 4: <Debit("w1") line 22, col 5 to line 25, col 43 of module WalletNaive>
/\ balance = 30
/\ debited = 70
/\ pc = [w1 |-> "committed", w2 |-> "checked"]

State 5: <Debit("w2") line 22, col 5 to line 25, col 43 of module WalletNaive>
/\ balance = -40
/\ debited = 140
/\ pc = [w1 |-> "committed", w2 |-> "committed"]

13 states generated, 11 distinct states found, 2 states left on queue.
The depth of the complete state graph search is 5.
```

The trace shows the exact race condition in five states. `w1` and `w2` both read `100`, then both subtract `70`. The final balance drops to `-40`.

## Step 2: Fix Safety with Optimistic Concurrency Control

To prevent the race condition, add a `version` counter to the account. Each worker reads both `balance` and `version`.

When a worker tries to commit, it checks two conditions atomically:

1. If the observed balance is below `Amount`, the worker rejects the request.
2. If `version` still matches `seenVersion[w]`, the worker subtracts `Amount`, increments `version`, and commits.
3. If `version` changed, the worker returns to `"idle"` and retries.

Save this model as `WalletCAS.tla`:

```tla
---- MODULE WalletCAS ----
EXTENDS Integers

CONSTANTS Workers, InitialBalance, Amount
VARIABLES balance, version, debited, pc, seenBalance, seenVersion

vars == <<balance, version, debited, pc, seenBalance, seenVersion>>

Init ==
    /\ balance = InitialBalance
    /\ version = 0
    /\ debited = 0
    /\ pc = [w \in Workers |-> "idle"]
    /\ seenBalance = [w \in Workers |-> 0]
    /\ seenVersion = [w \in Workers |-> 0]

ReadState(w) ==
    /\ pc[w] = "idle"
    /\ seenBalance' = [seenBalance EXCEPT ![w] = balance]
    /\ seenVersion' = [seenVersion EXCEPT ![w] = version]
    /\ pc' = [pc EXCEPT ![w] = "read"]
    /\ UNCHANGED <<balance, version, debited>>

CommitOrRetry(w) ==
    /\ pc[w] = "read"
    /\ IF seenBalance[w] < Amount
       THEN /\ pc' = [pc EXCEPT ![w] = "rejected"]
            /\ UNCHANGED <<balance, version, debited, seenBalance, seenVersion>>
       ELSE IF version = seenVersion[w]
            THEN /\ balance' = balance - Amount
                 /\ version' = version + 1
                 /\ debited' = debited + Amount
                 /\ pc' = [pc EXCEPT ![w] = "committed"]
                 /\ UNCHANGED <<seenBalance, seenVersion>>
            ELSE /\ pc' = [pc EXCEPT ![w] = "idle"]
                 /\ UNCHANGED <<balance, version, debited, seenBalance, seenVersion>>

Done ==
    /\ \A w \in Workers : pc[w] \in {"committed", "rejected"}
    /\ UNCHANGED vars

Next ==
    \/ \E w \in Workers : ReadState(w) \/ CommitOrRetry(w)
    \/ Done

SpecNoFairness == Init /\ [][Next]_vars
SpecFair == Init /\ [][Next]_vars /\ WF_vars(Next)

TypeOK ==
    /\ balance \in Int
    /\ version \in Nat
    /\ debited \in Nat
    /\ pc \in [Workers -> {"idle", "read", "committed", "rejected"}]

NonNegativeBalance == balance >= 0
Conservation == balance + debited = InitialBalance
EventuallyDone == \A w \in Workers : <>(pc[w] \in {"committed", "rejected"})
====
```

Notice the new temporal property `EventuallyDone`. Safety invariants prove that nothing bad happens (`balance >= 0`). Liveness properties prove that something good eventually happens (every worker reaches `"committed"` or `"rejected"`).

## Step 3: Check Liveness and Fairness

First, test `WalletCAS.tla` with `SpecNoFairness` in `WalletCASNoFair.cfg`:

```text
SPECIFICATION SpecNoFairness
CONSTANTS
    Workers = {"w1", "w2"}
    InitialBalance = 100
    Amount = 70
INVARIANT TypeOK
INVARIANT NonNegativeBalance
INVARIANT Conservation
PROPERTY EventuallyDone
```

Run `everystate`:

```sh
npx everystate -config WalletCASNoFair.cfg WalletCAS.tla
```

All three safety invariants pass across 14 distinct states. However, `EventuallyDone` fails with exit status `13`:

```text
Error: Temporal property EventuallyDone was violated.

Error: The following behavior constitutes a counter-example:
...
State 4: <ReadState("w1") line 18, col 5 to line 22, col 46 of module WalletCAS>
/\ seenBalance = [w1 |-> 30, w2 |-> 100]
/\ balance = 30
/\ debited = 70
/\ seenVersion = [w1 |-> 1, w2 |-> 0]
/\ pc = [w1 |-> "read", w2 |-> "committed"]
/\ version = 1

State 5: Stuttering
```

In TLA+, `[][Next]_vars` allows stuttering steps where no variables change. Without a fairness assumption, the system can pause forever after State 4, so `w1` never finishes.

Switch the configuration in `WalletCAS.cfg` to `SpecFair`, which adds weak fairness (`WF_vars(Next)`):

```text
SPECIFICATION SpecFair
CONSTANTS
    Workers = {"w1", "w2"}
    InitialBalance = 100
    Amount = 70
INVARIANT TypeOK
INVARIANT NonNegativeBalance
INVARIANT Conservation
PROPERTY EventuallyDone
```

Run `everystate` again:

```sh
npx everystate WalletCAS.tla
```

Both safety and liveness now pass with exit status `0`:

```text
Model checking completed. No error has been found.
19 states generated, 14 distinct states found, 0 states left on queue.
The depth of the complete state graph search is 5.
```

## Running `everystate` in CI and TypeScript

`everystate` includes features designed for automated pipelines:

- Use `-json` to print one structured JSON result object.
- Use `-workers auto` to run parallel breadth-first search across CPU cores with the same counterexamples as one worker.
- Use `-continue` (added in `v0.4.13`) to keep searching and report every invariant violation in one run.
- Use `-Xmx` (also in `v0.4.13`) to cap memory usage for large models.

For a repository with several specifications, `everystate test` runs a manifest of expected outcomes. Create `suite.json`:

```json
[
  { "spec": "WalletNaive.tla", "expect": "safety" },
  { "spec": "WalletCAS.tla", "cfg": "WalletCASNoFair.cfg", "expect": "liveness" },
  { "spec": "WalletCAS.tla", "cfg": "WalletCAS.cfg", "expect": "ok" }
]
```

Run the suite:

```sh
npx everystate test suite.json --format human
```

Output:

```text
PASS  WalletNaive.tla  safety  5 ms
PASS  WalletCAS.tla  ok  5 ms
PASS  WalletCAS.tla (WalletCASNoFair.cfg)  liveness  5 ms
3 checks: 3 passed, 0 failed in 0.01 s (10 at a time)
```

You can also run the WebAssembly build directly from TypeScript or Node:

```ts
import { readFileSync } from "node:fs"
import { check } from "everystate"

const tlaSource = readFileSync("WalletNaive.tla", "utf8")
const cfgSource = readFileSync("WalletNaive.cfg", "utf8")

const { result } = check({
  root: "WalletNaive",
  modules: { WalletNaive: tlaSource },
  config: cfgSource,
})

console.log({
  status: result.status,
  name: result.name,
  exit: result.exit,
  distinct: result.distinct,
})
```

Running this script prints:

```text
{
  status: 'invariant',
  name: 'NonNegativeBalance',
  exit: 12,
  distinct: 11
}
```

## When Formal Verification Is Worth the Effort

Model checking does not replace unit tests or integration tests. A TLA+ model abstracts away HTTP parsing, SQL syntax, and network libraries.

Write a small TLA+ specification when you design:

- Shared state updated by concurrent workers or retries.
- Distributed workflows with outbox tables, leases, or idempotency keys.
- State machines where an invalid transition causes financial loss or data corruption.

Skip TLA+ for CRUD endpoints, UI layout logic, and stateless transformations. Standard type checks and unit tests cover those faster.

In a future post, we will bridge the gap between the model and production code by checking real execution traces against a TLA+ spec with `everystate conform`.
