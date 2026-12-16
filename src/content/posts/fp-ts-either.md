---
title: "FP-TS Either"
excerpt: "Abbastanza fp-ts per essere pericolosi"
date: 2022-04-05
updatedDate: 2022-04-05
tags:
  - typescript
  - fp-ts
  - functional-programming
lang: it
draft: false
---

Un `Either` rappresenta una computazione che può avere due risultati, chiamati rami o binari (`left` e `right`).

La maggior parte delle volte, lo si usa **per rappresentare una computazione che può fallire**. Il ramo sinistro rappresenta il caso d’errore, il ramo destro il caso di successo.

Quando si manipola un `Either`, se entriamo nel ramo sinistro, la maggior parte delle volte non eseguiamo rielaborazioni dell’errore e restituiamo l’errore incapsulato da esso (è sempre accessibile, però con altre funzioni di trasformazione). Se siamo nel ramo destro continuiamo a manipolare il valore mantenendolo nel ramo destro.

Un `Either` è tipizzato `Either<E, A>` dove `E` è il tipo del ramo sinistro (`E` sta per errore per convenzione) ed `A` è il ramo destro.

Si preferisce utilizzare un `Either` rispetto ad una `Option` quando lo stato di errore è significativo e va mantenuto (esempio: validazione).

## Costruire un Either

### Partendo da un valore

Il modo più semplice per costruire un `Either` è utilizzare i costruttori `left` e `right` che restituiscono un valore incapsulato come un `Either` di tipo Left o Right.

```ts
import * as E from 'fp-ts/Either';

const leftValue = E.left("value"); // -> questo è il ramo sinistro
const rightValue = E.right("value"); // -> questo è il ramo destro
```

Si ha a disposizione anche la funzione `fromNullable`. Nel caso in cui il valore fosse `null` o `undefined` bisogna fornire a `fromNullable` cosa va inserito nel ramo sinistro, ed il valore viene automaticamente inserito nel ramo destro.

```ts
import * as E from 'fp-ts/Either';

const leftValue = E.fromNullable("value was nullish")(null); // Either.Left('value was nullish')
const rightValue = E.fromNullable("value was nullish")("value"); // Either.Right("value")
```

È possibile fornire una funzione di validazione (predicate) per costruire un `Either` con la funzione `fromPredicate`.

Rispetto ad `Option` è un po’ più complesso.

È necessario passare una funzione che controlli che il valore sia corretto (per decidere in quale ramo andare). Questa funzione può essere una semplice funzione che restituisce un `boolean`, oppure una type guard. Successivamente bisogna fornire un valore per il ramo sinistro.

```ts
import * as E from 'fp-ts/Either';

type EvenNumber = number;
const isEven = (num: number) => num % 2 === 0;
const isEvenTypeGuard = (num: number): num is EvenNumber => num % 2 === 0;
const eitherBuilder = E.fromPredicate(
  isEven, // qui possiamo utilizzare isEvenTypeGuard per fare inferenza del tipo number ed avere un Either<E, EvenNumber>
  (number) => `${number} is an odd number`
);
// Qui quando utilizziamo eitherBuilder si ottiene un Either<string, number>

const leftValue = eitherBuilder(3); // Either.left('3 is an odd number')
const rightValue = eitherBuilder(4); // Either.right(4)
```

### Da un’altra struttura dati

Si può costruire un `Either` partendo da una `Option`. Funziona esattamente come `fromNullable`, come abbiamo visto prima una `Option` può rappresentare un valore `nullable`.

```ts
import * as E from 'fp-ts/Either';
import * as O from 'fp-ts/Option';

const noneValue = O.none;
const someValue = O.some("value");

const left = E.fromOption("value was nullish")(noneValue); // Either.Left('value was nullish')
const right = E.fromOption("value was nullish")(someValue); // Either.Right('value')
```

## Lavorare con i valori

Quando un valore è incapsulato da un `Either`, proprio come `Option`, si può trasformare ed eseguire computazioni sequenziali.

### Trasformare i valori con map

Se si vuole trasformare il valore contenuto in un `Either` in base al fatto che sia nel ramo `Left` o `Right`, si può utilizzare la funzione `map` per manipolare il ramo destro, e `mapLeft` per manipolare il sinistro:

```ts
import * as E from 'fp-ts/Either';

const leftValue = E.left('Empty');
const rightValue = E.right(2);

const double = (_: number) => _ * 2;

const addErrorContext = (err: string) => `The error is: ${err}`;

E.map(double)(leftValue); // Either.Left('Empty')
E.map(double)(rightValue); // Either.Right(4)

E.mapLeft(addErrorContext)(rightValue); // Either.Right(2)
E.mapLeft(addErrorContext)(leftValue); // Either.Left('The error is Empty')
```

### Trasformare i valori con chain

Se si vuole trasformare il valore contenuto in un `Either` in base al fatto che sia nella traccia sinistra o destra, ma si vuole vincolare comunque la computazione ad un altro `Either` si può utilizzare la funzione `chain`.

`chain` funziona come `map`, con la particolarità aggiuntiva che se ha come input un `Either`, l'output sarà appiattito: anziché contenere un `Either` annidato in un altro `Either`, conterrà soltanto un `Either` con il risultato finale:

```ts
import * as E from 'fp-ts/Either';
import { pipe } from 'fp-ts/function';

const someEvenValue = E.right(2);
const someOddValue = E.right(3);

const isEven = (number: number) => number % 2 === 0;

const doubleIfEven = (num: number) =>
  pipe(
    num,
    E.fromPredicate(isEven, (n) =>
      `validation failed: ${n} is not even`
    ),
    E.map((x) => x * 2)
  );

E.map(doubleIfEven)(someEvenValue); // Either.Right(Either.Right(4))
E.chain(doubleIfEven)(someEvenValue); // Either.Right(4)
E.chain(doubleIfEven)(someOddValue); // Either.Left('validation failed: 3 is not even')
```

## Ottenere il valore dell’Either

Questa parte somiglia a quella della `Option`. Ci sono due *distruttori* `Either`, molto simili a quelli visti in precedenza.

### Ottenere il valore con un fallback

Le funzioni `getOrElse` e `getOrElseW` funzionano esattamente come quelle della `Option`. È necessario fornire un valore di ritorno se si è nel ramo sinistro.

```ts
import * as E from 'fp-ts/Either';

const leftValue = E.left("Division by Zero!");
const rightValue = E.right(10);

E.getOrElse(() => 0)(leftValue); // 0
E.getOrElse(() => 0)(rightValue); // 10
```

### Estrarre il valore ed eseguire computazioni aggiuntive

Il distruttore `match`, anche in questo caso, accetta due funzioni: la prima rappresenta cosa fare quando si è nel binario sinistro, la seconda cosa fare quando si è in quello destro.

```ts
import * as E from 'fp-ts/Either';

const leftValue = E.left("Division by Zero!");
const rightValue = E.right(10);

const doubleOrZero = E.match(
  (eitherError: string) => {
    console.log(`The error was ${eitherError}`);
    return 0;
  }, // ramo sinistro
  (value: number) => 2 * value // ramo destro
);

doubleOrZero(leftValue); // logga "The error was Division by Zero!" e restituisce 0
doubleOrZero(rightValue); // 20
```

Tradotto, rielaborato e integrato partendo da [https://github.com/inato/fp-ts-cheatsheet](https://github.com/inato/fp-ts-cheatsheet)
