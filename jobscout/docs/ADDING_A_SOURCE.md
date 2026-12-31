# Adding a job source

Use an official API. JobScout does not read the web pages of sites whose terms prohibit it (Indeed, Dice, ZipRecruiter
and LinkedIn among them): those listings go through **Add listings by hand**.

A source is a class with an id and one method:

```ts
export interface JobSource {
  readonly id: SourceId;
  search(query: SearchQuery): Promise<Job[]>;
}
```

1. **Name it.** In `src/shared/types.ts`, add the id to `LIVE_SOURCES` and its display name to `SOURCE_LABELS`. If it
   needs keys, add their names to `SECRET_NAMES`. The compiler then points at most of the places below.
2. **Write the adapter** in `src/main/sources/<id>.ts`. `adzuna.ts` is a good model.
   - Read keys through the `GetSecret` function when `search` runs, not in the constructor, so a new key works at once.
     With no key, throw `new SourceError('not_configured', '…')`.
   - Send every request through `HttpClient`, which does the rate limit, timeout, retries and error messages.
   - Use `runCalls` if the API takes one phrase and one place at a time. It also keeps partial results.
   - Check each item with a Zod schema and skip the ones that fail, rather than losing the whole page.
   - Return plain text (`htmlToText`), yearly salaries, ISO dates, and `null` for what the API does not say.
     Do not present an estimate as a stated salary.
   - Never put a URL in an error message. It may hold a key.
3. **Register it** in `createLiveSources` in `src/main/sources/index.ts`, with a request limit below the API's own. If
   it needs keys, add them to `hasKeys` in `src/main/index.ts` and to `KEYS` in `src/renderer/src/screens/Settings.tsx`.
4. **Document the keys** in `.env.example` and the README.
5. **Test it** in `tests/unit/sources.test.ts` with a saved answer in `fixtures/`: the fields, the request it sends, a
   missing key and a failure part way.

Saved searches keep the sources they were saved with, so an existing one will not use a new source until it is saved again.
