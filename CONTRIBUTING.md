# Contributing to Saseo

Thanks for wanting to help. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug or asking for something

Open an issue at [day50-dev/saseo](https://github.com/day50-dev/saseo/issues). For a bug, say what you did, what you
expected and what happened instead; a screenshot and the canvas link help. Check the open issues first, in case it's
already there.

## Before you change anything

Read [docs/AXIOMS.md](docs/AXIOMS.md). These are settled positions about maps, shapes, explanations and the canvas, and
they aren't reopened in pull requests. The shape language's catalog is [docs/SHAPES.md](docs/SHAPES.md): nothing outside
it is drawn. Its grammar and open questions are in [docs/spec.html](docs/spec.html): anything marked open there isn't
built until it's decided. If your change touches one of these, open an issue to talk it over first.

## Running it

You need Node 20 or later.

```bash
npm install
npm run dev
```

That starts the server and the Vite dev server together. The server keeps its data in a data folder of its own; the
language model, search and speech services are set in Settings.

## Tests

```bash
npm test
```

That runs the unit, API and browser suites against a fake model, so nothing leaves your machine. The browser suite
uses Chrome at `/usr/bin/google-chrome` (set `CHROME` to use another). `npm run test:live` runs against a real model
and costs model calls. [docs/FEATURES.md](docs/FEATURES.md) lists every feature with an ID; tests carry the same ID, so
`grep -rn "F-CALL" test/` finds a feature's tests. A new feature gets an ID there and tests that carry it.

Run `npm run typecheck` too.

## Pull requests

- Keep each one to one change, and say why in the description.
- Add or update tests for what you changed, and make sure `npm test` passes.
- Match the style around you. Comments say why, not what.
- Interface text is plain, direct American English.

## License

By contributing, you agree your work is released under the repository's [MIT license](LICENSE).

## Conduct

Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md).
