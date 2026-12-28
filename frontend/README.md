# The ProtoELN website

The website of ProtoELN, a single-page app in TypeScript, built with Vue 3, Vite and Tailwind CSS.
It gets everything it shows from the API in `backend/`.

## Where things are

| Folder or file    | What's in it                                                        |
| ----------------- | ------------------------------------------------------------------- |
| `src/pages/`      | One component for each page                                         |
| `src/components/` | Parts that pages share                                              |
| `src/editor/`     | The entry editor's own parts                                        |
| `src/router/`     | Which page is at which address                                      |
| `src/site.ts`     | Who runs the site, and what its privacy notice and link preview say |
| `src/__tests__/`  | Unit tests of pages and components, with a fake API                 |
| `e2e/`            | Browser tests of the built website with the real API                |
| `public/`         | Files served as they are, such as icons and `robots.txt`            |

## Commands

Run these from the repo's root, not from this folder.

```bash
just install      # install all packages
just backend-dev  # run the API
just web-dev      # run the website, at http://127.0.0.1:5174
just web-check    # formatting, lint, types and unit tests, as CI runs them
just web-test     # unit tests only; add a name to run one file, e.g. `just web-test pages`
just web-build    # build the website
just web-e2e      # build it, then run the browser tests
```

## More

- [Development](../docs/development.md): setting up and working on the code
- [Deployment](../docs/deployment.md): putting it online, and running your own
- [Brand](../docs/brand.md): the mark, colours and type
