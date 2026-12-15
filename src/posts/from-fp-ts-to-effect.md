---
layout: post
title: "From fp-ts to Effect: Typed Errors, Dependencies, and Why the Ergonomics Changed"
excerpt: "How Effect replaces fp-ts's transformer stack with typed error unions, generator workflows, and composable service layers."
date: 2026-12-15
updatedDate: 2026-12-15
tags:
  - post
  - typescript
  - effect
  - fp-ts
  - functional-programming
draft: false
---

A few years ago I wrote two short notes on `fp-ts` covering [`Option`](/post/fp-ts-option/) and [`Either`](/post/fp-ts-either/). Those two data types aged well: making nullability and failure explicit in the type system still pays off immediately.

What did not age well in production TypeScript codebases was scaling `fp-ts` past pure functions. The moment a workflow becomes asynchronous, can fail with three distinct domain errors, and needs two repositories injected for testing, you stop thinking about the domain and start fighting combinator names.

That friction is the main reason **Effect** (`effect@4.2.1` at the time of writing) replaced `fp-ts` as the default choice for typed functional architecture in TypeScript. Not because it invented a new theoretical model, but because it fixed the day-to-day ergonomics of typed errors and dependency injection.

## A Concrete Workflow

Take a small, realistic backend operation: creating a workspace for a user.

1. Load the user from a repository (`UserNotFound`).
2. Check whether their plan still has room for another workspace (`QuotaExceeded`).
3. Persist the new workspace (`StorageError`).

Shared domain types for both implementations:

```ts
interface User {
  readonly id: string
  readonly plan: "free" | "pro"
  readonly workspaceCount: number
}

interface Workspace {
  readonly id: string
  readonly ownerId: string
  readonly name: string
}
```

## Where `fp-ts` Starts Fighting You

With `fp-ts`, async operations that can fail live in `TaskEither<E, A>`, while synchronous checks live in `Either<E, A>`. Even before adding dependency injection, composing three steps forces you to pick the exact combinator for both lifting (`EitherK`) and error-union widening (`W`):

```ts
import { pipe } from "fp-ts/function"
import * as E from "fp-ts/Either"
import * as TE from "fp-ts/TaskEither"

type FpUserNotFound = { readonly _tag: "UserNotFound"; readonly userId: string }
type FpQuotaExceeded = {
  readonly _tag: "QuotaExceeded"
  readonly userId: string
  readonly limit: number
}
type FpStorageError = { readonly _tag: "StorageError"; readonly cause: unknown }

interface FpUserRepo {
  readonly findById: (id: string) => TE.TaskEither<FpUserNotFound, User>
}

interface FpWorkspaceRepo {
  readonly create: (
    ownerId: string,
    name: string
  ) => TE.TaskEither<FpStorageError, Workspace>
}

const fpCheckQuota = (user: User): E.Either<FpQuotaExceeded, User> => {
  const limit = user.plan === "pro" ? 20 : 2
  return user.workspaceCount < limit
    ? E.right(user)
    : E.left({ _tag: "QuotaExceeded", userId: user.id, limit })
}

const fpCreateWorkspaceTE = (
  userRepo: FpUserRepo,
  workspaceRepo: FpWorkspaceRepo
) => (
  userId: string,
  name: string
): TE.TaskEither<FpUserNotFound | FpQuotaExceeded | FpStorageError, Workspace> =>
  pipe(
    userRepo.findById(userId),
    TE.chainEitherKW(fpCheckQuota),
    TE.chainW((user) => workspaceRepo.create(user.id, name))
  )
```

Now suppose you do not want to thread `userRepo` and `workspaceRepo` as manual curried parameters through every layer of your application. The idiomatic `fp-ts` answer is `ReaderTaskEither<R, E, A>`:

```ts
import * as RTE from "fp-ts/ReaderTaskEither"

interface AppEnv {
  readonly userRepo: FpUserRepo
  readonly workspaceRepo: FpWorkspaceRepo
}

const fpCreateWorkspaceRTE = (
  userId: string,
  name: string
): RTE.ReaderTaskEither<
  AppEnv,
  FpUserNotFound | FpQuotaExceeded | FpStorageError,
  Workspace
> =>
  pipe(
    RTE.ask<AppEnv>(),
    RTE.chainTaskEitherK((env) => env.userRepo.findById(userId)),
    RTE.chainEitherKW(fpCheckQuota),
    RTE.bindTo("user"),
    RTE.bindW("env", () => RTE.ask<AppEnv>()),
    RTE.chainTaskEitherKW(({ env, user }) =>
      env.workspaceRepo.create(user.id, name)
    )
  )
```

Look closely at what happened to a three-step business function:

- **Combinator taxonomy leak:** you have to remember the difference between `chain`, `chainW`, `chainEitherK`, `chainEitherKW`, `chainTaskEitherK`, and `chainTaskEitherKW`.
- **Variable scoping via `Do` notation:** keeping both `user` and `env` in scope requires `bindTo` and `bindW`.
- **Coarse-grained environments:** `ReaderTaskEither` encourages a monolithic `AppEnv` object. If you split it into fine-grained interfaces (`{ userRepo } & { workspaceRepo }`), you pay for it again with widening combinators or `RTE.local` at every call site.

None of this is impossible to write, and experienced `fp-ts` teams do write it. The cost shows up during code review, refactoring, and onboarding.

## One Type for All Three Channels: `Effect<A, E, R>`

Effect collapses `Option`, `Either`, `Task`, `TaskEither`, and `ReaderTaskEither` into a single core type:

```ts
Effect.Effect<Success, Error, Requirements>
```

- `Success` (`A`): the value produced when the effect succeeds.
- `Error` (`E`): a union of expected, typed failures.
- `Requirements` (`R`): a union of services required to run the effect.

Because every step returns an `Effect`, there is no transformer stack to lift across. Sync checks, async I/O, and dependency lookups all compose through the same mechanism.

*(Note: all Effect examples below target **Effect v4** (`effect@4.2.1`), where `Context.Service` consolidated the v3 `Context.Tag` / `Effect.Tag` patterns.)*

## Typed Errors and `Effect.gen`

First, model expected failures with `Data.TaggedError` and declare service contracts with `Context.Service`:

```ts
import { Context, Data, Effect } from "effect"

class UserNotFound extends Data.TaggedError("UserNotFound")<{
  readonly userId: string
}> {}

class QuotaExceeded extends Data.TaggedError("QuotaExceeded")<{
  readonly userId: string
  readonly limit: number
}> {}

class StorageError extends Data.TaggedError("StorageError")<{
  readonly cause: unknown
}> {}

class UserRepo extends Context.Service<
  UserRepo,
  {
    readonly findById: (id: string) => Effect.Effect<User, UserNotFound>
  }
>()("app/UserRepo") {}

class WorkspaceRepo extends Context.Service<
  WorkspaceRepo,
  {
    readonly create: (
      ownerId: string,
      name: string
    ) => Effect.Effect<Workspace, StorageError>
  }
>()("app/WorkspaceRepo") {}
```

Now write the quota check and the workflow using `Effect.gen`:

```ts
const checkQuota = (user: User): Effect.Effect<User, QuotaExceeded> => {
  const limit = user.plan === "pro" ? 20 : 2
  return user.workspaceCount < limit
    ? Effect.succeed(user)
    : Effect.fail(new QuotaExceeded({ userId: user.id, limit }))
}

const createWorkspace = (userId: string, name: string) =>
  Effect.gen(function* () {
    const userRepo = yield* UserRepo
    const workspaceRepo = yield* WorkspaceRepo

    const user = yield* userRepo.findById(userId)
    yield* checkQuota(user)
    return yield* workspaceRepo.create(user.id, name)
  })
```

TypeScript infers the return type of `createWorkspace` automatically without a single manual annotation:

```ts
Effect.Effect<
  Workspace,
  UserNotFound | QuotaExceeded | StorageError,
  UserRepo | WorkspaceRepo
>
```

Notice what disappeared:

- No `W` suffixes: yielding effects automatically unions both the `E` channel and the `R` channel.
- No `Do` notation: `user`, `userRepo`, and `workspaceRepo` are ordinary `const` bindings inside a generator function, with standard `if`/`else` control flow when you need it.
- Fine-grained dependencies by default: `createWorkspace` asks for `UserRepo | WorkspaceRepo`, nothing more. If you remove the `WorkspaceRepo` call during a refactor, it disappears from `R` automatically.

## Narrowing Errors at the Boundary

Tracking errors in a union is only half the story; the other half is discharging them selectively at the right layer.

Because `Data.TaggedError` attaches a literal `_tag`, `Effect.catchTags` lets you handle specific domain failures and **removes them from the error channel**:

```ts
const createWorkspaceOrHttpStatus = (userId: string, name: string) =>
  createWorkspace(userId, name).pipe(
    Effect.map((workspace) => ({ status: 201 as const, body: workspace })),
    Effect.catchTags({
      UserNotFound: (err) =>
        Effect.succeed({
          status: 404 as const,
          body: `User ${err.userId} not found`,
        }),
      QuotaExceeded: (err) =>
        Effect.succeed({
          status: 403 as const,
          body: `Workspace limit (${err.limit}) reached for ${err.userId}`,
        }),
    })
  )
```

After `Effect.catchTags`, the inferred error channel of `createWorkspaceOrHttpStatus` is no longer `UserNotFound | QuotaExceeded | StorageError`. It is narrowed to just `StorageError`. The compiler guarantees that the HTTP boundary mapped the expected domain errors while still forcing the caller (or a top-level middleware) to decide what happens on storage failures.

## Hiding Construction Dependencies with `Layer`

The other weakness of `ReaderTaskEither` shows up when a dependency has its own dependencies. Suppose the production `WorkspaceRepo` needs a `Database` connection pool.

If you wire that naively through a `Reader` environment, `Database` leaks into the signature of every function that calls `WorkspaceRepo`, or you fall back to imperative startup wiring outside the type system.

In Effect, a `Layer<ROut, E, RIn>` separates **what a service provides** (`ROut`) from **what it needs to be built** (`RIn`):

```ts
import { Layer } from "effect"

class Database extends Context.Service<
  Database,
  {
    readonly insertWorkspace: (
      ownerId: string,
      name: string
    ) => Effect.Effect<Workspace, StorageError>
  }
>()("app/Database") {}

const WorkspaceRepoLive = Layer.effect(
  WorkspaceRepo,
  Effect.gen(function* () {
    const db = yield* Database
    return {
      create: (ownerId, name) => db.insertWorkspace(ownerId, name),
    }
  })
)
// Type: Layer.Layer<WorkspaceRepo, never, Database>

const DatabaseLive = Layer.succeed(Database, {
  insertWorkspace: (ownerId, name) =>
    Effect.succeed({ id: "ws_live_1", ownerId, name }),
})

const LiveWorkspaceRepoLayer = WorkspaceRepoLive.pipe(
  Layer.provide(DatabaseLive)
)
// Type: Layer.Layer<WorkspaceRepo, never, never>
```

`createWorkspace` never knows `Database` exists. Its requirement remains `UserRepo | WorkspaceRepo`.

In tests, you swap in in-memory layers with `Layer.succeed` and merge them at the edge:

```ts
const InMemoryUserRepo = Layer.succeed(UserRepo, {
  findById: (id) =>
    id === "u_1"
      ? Effect.succeed({ id: "u_1", plan: "free", workspaceCount: 1 })
      : id === "u_2"
        ? Effect.succeed({ id: "u_2", plan: "free", workspaceCount: 2 })
        : Effect.fail(new UserNotFound({ userId: id })),
})

const InMemoryWorkspaceRepo = Layer.succeed(WorkspaceRepo, {
  create: (ownerId, name) =>
    Effect.succeed({ id: "ws_1", ownerId, name }),
})

const TestLayer = Layer.mergeAll(InMemoryUserRepo, InMemoryWorkspaceRepo)

const result = await Effect.runPromise(
  createWorkspaceOrHttpStatus("u_2", "beta").pipe(Effect.provide(TestLayer))
)
// { status: 403, body: "Workspace limit (2) reached for u_2" }
```

If you forget to provide `UserRepo` or `WorkspaceRepo` before calling `Effect.runPromise`, TypeScript refuses to compile. You cannot accidentally ship a missing dependency to runtime.

## Trade-offs: When Effect Is Worth It

Moving from `fp-ts` to Effect is not a free lunch:

- **You adopt a runtime, not just a utility library.** Effect executes programs on a fiber runtime with structured concurrency, interruption, and resource scopes. That is a huge advantage once you need timeouts, retries, or graceful shutdown, and unnecessary weight if you only wanted a `Result` type.
- **Learning curve and ecosystem gravity.** Generators (`Effect.gen`) look familiar to anyone who writes `async`/`await`, which makes day-one onboarding much smoother than `ReaderTaskEither`. Still, layers, scopes, defects vs. typed errors, and fiber interruption are real concepts a team has to learn.
- **Small utilities do not need it.** For a small pure library or a one-off script, a plain discriminated union (or `fp-ts`'s `Option` and `Either`) keeps the dependency footprint tiny.

Where Effect wins decisively is in long-lived TypeScript services where async orchestration, typed error handling, testing, and resource lifecycles collide every day. It keeps the type-level guarantees that made `fp-ts` compelling, while removing the combinator ceremony that made teams give up on it.
