---
layout: post
title: "From fp-ts to Effect: Typed Errors and Dependencies"
excerpt: "Effect replaces nested fp-ts types with one type, typed error unions, and service layers."
permalink: /post/from-fp-ts-to-effect/index.html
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

In earlier posts on this blog, I covered `Option` and `Either` in `fp-ts`. Those two types make null values and errors explicit in TypeScript.

Problems start when `fp-ts` grows beyond pure functions. A real backend workflow runs asynchronously, fails with several errors, and needs dependencies for tests. In `fp-ts`, that code requires many combinator names.

**Effect** (`effect@4.2.1`) solves this problem. It keeps typed errors and dependency injection, but makes daily TypeScript code much simpler to write and read.

## The Example Workflow

Consider one backend operation: create a workspace for a user. It has three steps:

1. Load the user from a repository (`UserNotFound`).
2. Check if the user plan allows a new workspace (`QuotaExceeded`).
3. Save the new workspace (`StorageError`).

Both examples below use the same domain types:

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

## Where `fp-ts` Adds Complexity

In `fp-ts`, async steps that can fail use `TaskEither<E, A>`. Synchronous checks use `Either<E, A>`.

To combine these three steps, you must select specific combinators. You need `EitherK` to lift `Either` into `TaskEither`. You also need `W` to widen the error union.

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

Next, remove the manual `userRepo` and `workspaceRepo` parameters. In `fp-ts`, you move to `ReaderTaskEither<R, E, A>`:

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

This three-step function now has three sources of friction:

- **Many combinator names:** You must know when to use `chain`, `chainW`, `chainEitherK`, `chainEitherKW`, `chainTaskEitherK`, and `chainTaskEitherKW`.
- **Manual variable scope:** To keep `user` and `env` in scope, you must use `bindTo` and `bindW`.
- **Large environment objects:** `ReaderTaskEither` pushes you toward one large `AppEnv` interface. Smaller interfaces require extra widening combinators or `RTE.local`.

Experienced teams can write this code. However, it slows down code reviews, refactoring, and onboarding.

## One Type in Effect: `Effect<A, E, R>`

Effect replaces `Option`, `Either`, `Task`, `TaskEither`, and `ReaderTaskEither` with one core type:

```ts
Effect.Effect<Success, Error, Requirements>
```

Each type parameter has one role:

- `Success` (`A`): The value returned on success.
- `Error` (`E`): The union of expected typed errors.
- `Requirements` (`R`): The union of services that the effect needs.

Every step returns an `Effect`. You do not lift values between different types. Sync checks, async I/O, and service lookups all compose in the same way.

*(Note: All examples below use **Effect v4** (`effect@4.2.1`). In v4, `Context.Service` replaces the v3 `Context.Tag` and `Effect.Tag` APIs.)*

## Typed Errors and `Effect.gen`

First, define typed errors with `Data.TaggedError`. Then define service interfaces with `Context.Service`:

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

Next, write the quota check and the workflow with `Effect.gen`:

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

TypeScript infers the return type of `createWorkspace` automatically:

```ts
Effect.Effect<
  Workspace,
  UserNotFound | QuotaExceeded | StorageError,
  UserRepo | WorkspaceRepo
>
```

Compare this with `ReaderTaskEither`:

- **No `W` suffixes:** `yield*` automatically combines the `Error` and `Requirements` unions.
- **Standard local variables:** `user`, `userRepo`, and `workspaceRepo` are normal `const` variables. You can use standard `if` and `else` blocks.
- **Exact dependencies:** `createWorkspace` requires only `UserRepo | WorkspaceRepo`. If you remove `WorkspaceRepo` from the body, TypeScript removes it from `R`.

## Handle Specific Errors at the Boundary

Tracking errors in a union is the first step. The second step is handling them at the right layer.

Each `Data.TaggedError` has a literal `_tag` field. Use `Effect.catchTags` to handle specific errors and remove them from the `Error` type:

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

After `Effect.catchTags`, the `Error` channel of `createWorkspaceOrHttpStatus` is only `StorageError`. TypeScript confirms that this boundary handles `UserNotFound` and `QuotaExceeded`. The caller must still handle `StorageError`.

## Hide Setup Dependencies with `Layer`

Dependencies often have their own dependencies. For example, the production `WorkspaceRepo` needs a `Database` service.

With a `Reader` environment, `Database` leaks into every caller signature. The alternative is manual wiring outside the type system.

In Effect, `Layer<ROut, E, RIn>` separates two things:

- `ROut`: The service that the layer provides.
- `RIn`: The services that the layer needs to build `ROut`.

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

`createWorkspace` does not know about `Database`. Its requirements stay `UserRepo | WorkspaceRepo`.

In tests, replace live layers with in-memory layers using `Layer.succeed`:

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

If you forget to provide `UserRepo` or `WorkspaceRepo`, TypeScript fails to compile `Effect.runPromise`. Missing dependencies fail at compile time, not in production.

## Trade-offs: When to Use Effect

Effect also has real costs:

- **You add a runtime.** Effect runs code on a fiber runtime with concurrency, interruption, and resource scopes. This helps when you need timeouts, retries, or clean shutdown. It adds unnecessary complexity if you only need a `Result` type.
- **New concepts to learn.** `Effect.gen` looks like `async` and `await`, so basic code is easy to read. Still, your team must learn layers, scopes, defects, and fiber interruption.
- **Too heavy for small scripts.** For a small pure library or a short script, a discriminated union (or `Option` and `Either`) keeps dependencies small.

Use Effect in long-lived TypeScript services with async workflows, typed errors, and complex tests. It gives you the type safety of `fp-ts` without the combinator overhead.
