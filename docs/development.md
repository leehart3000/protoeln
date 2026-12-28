# Running ProtoELN locally

You need Node.js 24 (via fnm), pnpm and `just`, as in ProtoLIMS.

## Settings

The API reads its settings from environment variables, or from `backend/.env`, which git
ignores. Copy `backend/.env.example` to `backend/.env` and fill it in:

- **MongoDB**: the connection string of the Atlas cluster (Connect → Drivers) and the database
  to use (`protoeln-dev` for development). Atlas only accepts connections from IP addresses on
  the project's access list.
- **ORCID**: the sandbox client's ID and secret. The client needs the redirect URI
  `http://127.0.0.1:5174/api/v1/auth/orcid/callback`.

To keep the file (which holds passwords) outside the repository, save it somewhere else and give
its full path in the `PROTOELN_ENV_FILE` environment variable, for example in `~/.zshrc`:

```sh
export PROTOELN_ENV_FILE="$HOME/protoeln-settings/.env"
```

`just backend-dev`, `just backend-demo-data` and `import-records` then read it from there.
`just worker-dev` doesn't: Wrangler looks for settings only in the `backend` folder.

## Running

In two terminals:

```sh
just backend-dev
```

```sh
just web-dev
```

Then open **http://127.0.0.1:5174**. ORCID only sends you back to that address, and cookies
belong to a host name, so signing in from `localhost` first moves you to `127.0.0.1`.

The website runs on port 5174 and the API on 3000. The website passes requests for `/api` to
the API, so both share one address, as they will when deployed. ProtoLIMS uses ports 5173 and
8000, so both can run at once.

## The website's pages

| Address | Shows |
| --- | --- |
| `/` | Home: what ProtoELN is, and how many projects, notebooks and entries you can see |
| `/projects` | The projects you can see: your own, and any that are public |
| `/projects/new` | Creating a project (site admins) |
| `/projects/:code` | A project and its notebooks, and, for its admins, its members |
| `/projects/:code/edit` | Changing a project's details (its admins) |
| `/projects/:code/notebooks/new` | Creating a notebook in a project (its members) |
| `/notebooks` | Every notebook you can see, across projects |
| `/notebooks/:id` | A notebook and its entries |
| `/notebooks/:id/edit` | Changing a notebook's details (its owner and the project's admins) |
| `/notebooks/:id/entries/new` | Creating an entry in a notebook (members of its project) |
| `/entries` | Every entry you can see, across projects |
| `/profile` | Who you're signed in as, your ORCID record, and your role in each project |
| `/entries/:code` | An entry: its details, current draft and versions, and the result of its history check. Its author can edit the draft (in the Tiptap editor) and create versions |
| `/entries/:code/versions/:number` | One version of an entry, as it was made |
| `/about` | About this site |
| `/privacy` | The site's privacy notice |

Any other address shows "Page not found". The deployed site answers it with a 404 (see "How an
address is answered" in [deployment.md](deployment.md)), going by the list in
`backend/src/http/page-addresses.ts`. So whoever adds a page adds its address there too; a test
fails until they do.

Pages load data from the API with TanStack Query for Vue, which keeps answers for 30 seconds,
so moving between pages is quick. As in ProtoLIMS, the page tests replace `fetch` with a fake
API (`frontend/src/__tests__/helpers.ts`) rather than using a mocking library.

## On Cloudflare

To run the website and API as they run on Cloudflare, and to deploy them, see
[deployment.md](deployment.md).

## Example data

To have something to look at, add an example project, with a notebook and a few entries:

```sh
just backend-demo-data
```

It only writes to a development database (one whose name ends in `-dev`), and does nothing if
the example project is there already. Everything in it is invented, and says so; its author is
Josiah Carberry, a fictional researcher whose ORCID iD ORCID publishes for testing. The project
is public, so anyone can read it, signed in or not.

## Checks

```sh
just check
```

runs everything CI runs: formatting, linting, type-checking and tests with coverage, for the
content package, the backend and the frontend. Tests use a temporary MongoDB server, never Atlas.

## The browser test

The other tests check the website with a stand-in for the API, and the API without the website.
The browser test (`frontend/e2e`) checks that they work together: it builds the website, and reads
it in Chromium as a visitor would, under the site's security policy. It covers the home page, the
list of entries, an entry and an earlier version of it, and an address that doesn't exist. It
also checks what addresses answer, as the test site answers them as Cloudflare does, and fails if
the browser reports an error. It doesn't cover signing in or editing.

The first time, install the browser:

```sh
pnpm --dir frontend exec playwright install chromium
```

Then:

```sh
just web-e2e
```

It starts its own site at `http://127.0.0.1:4175` (`backend/test/e2e-server.ts`), with its own
temporary database holding the example data, and stops both afterwards. It needs no settings, and
never uses your development database or Atlas. CI runs it on merge requests only.
