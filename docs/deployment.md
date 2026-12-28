# Deployment

ProtoELN runs on [Cloudflare Workers](https://developers.cloudflare.com/workers/), with its data
in MongoDB Atlas. One Worker (`backend/src/worker.ts`, set up in `backend/wrangler.jsonc`)
serves the website and passes requests below `/api/` to the API, so both share one address, as in
development.

The API is the same Express app as under Node.js. It runs in one
[Durable Object](https://developers.cloudflare.com/durable-objects/), which keeps its MongoDB
connection open between requests: a plain Worker can't reuse a connection from one request in
the next, so it would have to connect to Atlas afresh (about 300 ms) for every request. The
Durable Object is placed in western Europe, near the Atlas cluster in AWS Ireland. Mongoose 9
and later run on Workers with Node.js compatibility turned on.

Cloudflare charges a Durable Object for the time it is in memory, and staging and production share
one free allowance of it (about 28 hours a day). When it runs out, Cloudflare refuses the API's
requests until midnight UTC. An open database connection keeps the object awake, so staging's API
closes its connection after 60 seconds without a request, and can then sleep
(`PROTOELN_DATABASE_IDLE_SECONDS` in `wrangler.jsonc`). The first request afterwards is slower, as
it has to connect again. Production keeps its connection: awake all day, it uses about 85% of the
allowance, so it can't run out on its own, and its visitors don't wait for a new connection after
a quiet spell.

| Site | Address | Database | ORCID |
| --- | --- | --- | --- |
| Staging | https://staging.protoeln.org | `protoeln-staging` | Sandbox |
| Production | https://protoeln.org | `protoeln` | Production |

## Running your own

**ProtoELN is a prototype, and isn't ready for a real lab's records.** Run your own to try it out or to
work on it, not to keep records you need.

ProtoELN is meant for labs to run themselves, and protoeln.org is a demonstration of it. This page
describes the demonstration's two sites. For your own, change what is particular to them:

- in `backend/wrangler.jsonc`: the Workers' names, `PROTOELN_PUBLIC_URL`, the database names, and the
  file store's endpoint and buckets. Decide the two access settings too: the demonstration's
  production site is read-only, and shows public projects to everyone (see "Settings" below);
- in `frontend/src/site.ts`: the site's addresses (the main one first), who runs it, how to contact
  them, what happens to that email and how long it's kept, who hosts it and how long their logs are
  kept, how long a session lasts (the same as `PROTOELN_SESSION_DAYS`), whether it has entries
  imported from others' notebooks, the data protection regulator, and where its source code is (the
  licence asks for yours to be offered, if you change it). Change the link preview's description
  and its picture's description too (the picture is `frontend/public/brand/link-preview.png`).
  Until the addresses are yours, the About page says that the people running the copy haven't said
  who they are, and the Privacy page shows no notice (except on your own computer, at `localhost`
  or `127.0.0.1`). The notice is an example, written for one site in the UK: whoever runs a copy is
  responsible for making theirs true, and right for their own law;
- the accounts, addresses, secrets and tokens described below, which are all your own;
- in `.gitlab-ci.yml`: the sites' addresses, if you deploy with GitLab CI, and `--demo` in the
  `smoke-production` job, unless yours is a read-only demonstration too.

The demonstration has no backups, as its data can be imported again. A lab's records can't be: they
would also need backups of the database and the files.

## Trying it locally first

```sh
just worker-dev
```

builds the website and runs it with the API as Cloudflare will, at http://127.0.0.1:8787. It
reads its settings from `backend/.env`, so it uses the development database. Signing in there
goes back to the usual development address.

## How an address is answered

| Address | Answer |
| --- | --- |
| A file, such as `/robots.txt` | The file, sent by Cloudflare without the Worker |
| A page of the website, such as `/entries` | 200 and the site's `index.html` |
| A page about a record that isn't there, such as `/entries/ELN-2099-9999` | 200 too; the page asks search engines not to list it |
| A missing file under `/assets/` | 404 with no page |
| Anything else, such as `/no-such-page` | 404 and the site's `index.html`, which shows "Page not found" |
| Below `/api/` | The API |

The Worker knows the pages from `backend/src/http/page-addresses.ts`. It doesn't ask the API
whether a record exists, which would slow the first page.

Opening a page other than the home page counts as a Worker request, as does any unknown address,
such as those bots try. Cloudflare's Free plan allows 100,000 a day for the whole account. The
site's files don't count, and these requests don't wake the API.

## Settings

Settings that aren't secret are in `wrangler.jsonc` (`vars`). The others are Worker secrets, set
once with Wrangler, which asks for each value (so it never appears in the terminal's history):

```sh
cd backend
pnpm exec wrangler secret put PROTOELN_MONGODB_URI
pnpm exec wrangler secret put PROTOELN_ORCID_CLIENT_ID
pnpm exec wrangler secret put PROTOELN_ORCID_CLIENT_SECRET
pnpm exec wrangler secret put PROTOELN_SITE_ADMINS
pnpm exec wrangler secret put PROTOELN_FILES_ACCESS_KEY_ID
pnpm exec wrangler secret put PROTOELN_FILES_SECRET_ACCESS_KEY
```

- **MongoDB:** staging has its own Atlas database user, which can only read and write the
  `protoeln-staging` database. Workers don't connect from fixed IP addresses, so the Atlas
  project's network access list must allow connections from anywhere (`0.0.0.0/0`); the
  database user's long, random password is what keeps others out.
- **ORCID:** staging uses the sandbox client, which needs the redirect URI
  `https://staging.protoeln.org/api/v1/auth/orcid/callback`.
- **Read-only lock:** `PROTOELN_READ_ONLY` (in `vars`) is `"false"` on staging, so it can be
  tried out fully. See `docs/read-only.md`.
- **Public projects:** `PROTOELN_PUBLIC_READ` (in `vars`) is `"true"` on staging and production,
  so anyone can read the projects marked public. When it's `"false"` (the default, for a lab's
  own private site), every project can be seen only by its members and site admins, however
  it's marked.

## Files (Cloudflare R2)

Files shown in entries, such as images, are kept in an S3-compatible object store: Cloudflare
R2 on staging and production. Locally, without one, entries show no images. Each site has its
own bucket, reached with an access key that can only read and write that bucket:

- Buckets: `protoeln-files-staging` (staging) and `protoeln-files` (production), both in the
  EU jurisdiction (so their data stays in the EU; it can't be changed after a bucket is made),
  neither public (files are served by the API, which checks who may see them). Each has its
  own account API token, with Object Read & Write on that bucket only.
- Settings: `PROTOELN_FILES_ENDPOINT` (`https://ACCOUNT_ID.eu.r2.cloudflarestorage.com`, the EU
  jurisdiction's address) and
  `PROTOELN_FILES_BUCKET` in `vars`; `PROTOELN_FILES_ACCESS_KEY_ID` and
  `PROTOELN_FILES_SECRET_ACCESS_KEY` as secrets. Set all four, or none: the API won't start
  with only some of them.

Other S3-compatible stores (Amazon S3, MinIO) work with the same settings, plus
`PROTOELN_FILES_REGION` for Amazon S3.

On Cloudflare, the Durable Object checks who may see a file, and the Worker in front of it sends
the bytes, straight from the store's own stream. The Workers runtime takes everything the API
writes to a response at once, however slowly the visitor reads, so a file sent through the API
would pile up in the Durable Object's memory. The API answers the Worker with the file's headers,
no body, and its key in an internal header, which the Worker removes. (It does so only when the
Worker's request says it can send files, so during a deploy, when the two can be on different
versions for some minutes, an older Worker is sent the file itself.) Under Node.js, the API
streams the file from the store itself, as fast as it's read.

## Rate limit

protoeln.org has one Cloudflare rate-limiting rule, set by hand in the dashboard under Security
rules, not by a deploy: more than 100 requests in 10 seconds from one IP address, to anything but
the files under `/assets/`, are blocked for 10 seconds. So it covers the website's pages, which
count towards the Worker's daily requests, as well as the API. It covers staging too, and
Cloudflare's Free plan allows one such rule. Opening an entry makes 10 of these requests and one
more for each image, which is why the limit isn't lower. Whoever runs their own ProtoELN needs to
set up their own.

## Who can reach staging

Staging can be written to, so it's behind [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/):
the whole address, website and API, asks for an email address on an allowed list, and emails a
one-time PIN. The Worker has no other address (`workers_dev` and `preview_urls` are off), so
Access can't be got round. Signing in with ORCID works behind it, as the browser carries
Access's cookie when ORCID sends it back.

## Security headers

Every response carries the same security headers as ProtoLIMS's (a content security policy that
lets pages run only the site's own scripts, no framing, and so on): the website's files and
pages from `frontend/public/_headers`, and the Worker's own responses, such as the API's, from
`backend/src/security-headers.ts`, which a test checks match.

## Deploying

Every push to `main` deploys to `staging.protoeln.org` by itself, once all of GitLab CI's checks
have passed (the `deploy-staging` job in `.gitlab-ci.yml`; see "Automatic deploys" below), and
a release tag deploys to protoeln.org (see "Production" below). To deploy by hand instead, for
example from a branch,

```sh
just deploy
```

runs every check, builds the website, and deploys the Worker to `staging.protoeln.org`.
The first time, connect the address afterwards: in the Cloudflare dashboard, open the Worker's
settings and add `staging.protoeln.org` as a custom domain. Later deploys leave it as it is. The
website is built with `VITE_APP_ENVIRONMENT=Staging`, so a gold "Staging" badge beside the logo
shows it isn't the real site ("Local" on your own computer; production has none).

The new website is served straight away, but the API has been seen to take a few minutes to
move to the new code (it runs in a Durable Object, which Cloudflare restarts on its own
schedule). Until it has, requests the new website makes of the new API may be answered "Not
found"; wait a few minutes and try again. To see whether it has, open `/api/v1/health`: its
`commit` is the one the API is running, and the page footer's is the website's.

## Automatic deploys

GitLab CI deploys with two Cloudflare API tokens, one for each site, which can only deploy that
site's Worker. They're set up once, after the Worker's first deploy by hand:

1. In the Cloudflare dashboard, go to Manage account, then Account API tokens, and choose Create
   Token. Set the scope to Specified Workers, choose only the site's Worker (`protoeln-staging` or
   `protoeln`), and give it the Editor role and nothing else. Create it, and copy the token (it's
   shown only once). Keep a copy in your password safe.
2. In GitLab, go to the project's Settings, then CI/CD, then Variables, and add:
   - `CLOUDFLARE_API_TOKEN`, once for each site: the site's token, with Environments set to
     `staging` or `production`. Tick Protect variable, and choose "Masked and hidden".
   - `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID (shown on the Workers page; it isn't
     secret). Tick Protect variable, and choose "Masked".

"Protect variable" means only protected branches (`main` is one by default) and tags can use them,
so a merge request can't. Setting Environments keeps each token out of every job but its own site's
deploy: left at All, the jobs that run the tests would get it too. GitLab lists each deploy under
Operate, then Environments, as `staging` or `production`.

These tokens can't change a site's address, which would need access to the whole of protoeln.org. So
the addresses are custom domains set in the Cloudflare dashboard, not `routes` in `wrangler.jsonc`:
with `routes` there, every deploy sets the address again, and fails.

## Production (protoeln.org)

protoeln.org is the public, read-only demo. It's the `production` environment in
`backend/wrangler.jsonc`: its own Worker (`protoeln`), its own database (`protoeln`), the real
ORCID (not the sandbox), and its own secrets. Its read-only lock is on, and every deploy keeps it
on; its data changes only by import (see `docs/read-only.md`).

### Setting it up (once)

1. **Database:** in Atlas, add a database user `protoeln-production` with a long, random password
   and only the built-in role `readWrite` on the `protoeln` database. Keep the connection string
   in your password safe.
2. **Address:** in Cloudflare's DNS for protoeln.org, make sure there's no record for
   `protoeln.org` itself (Cloudflare adds one when the address is connected to the Worker, and
   won't if one is there already).
3. **ORCID:** add `https://protoeln.org/api/v1/auth/orcid/callback` to the redirect URIs of the
   production ORCID client (the one ProtoLIMS uses).
4. **First deploy**, by hand, from your computer: `just deploy-production`. Then add `protoeln.org`
   as a custom domain in the Worker's settings, in the Cloudflare dashboard.
5. **Secrets**, as for staging but with `--env production` (in `backend`):

   ```sh
   pnpm exec wrangler secret put PROTOELN_MONGODB_URI --env production
   pnpm exec wrangler secret put PROTOELN_ORCID_CLIENT_ID --env production
   pnpm exec wrangler secret put PROTOELN_ORCID_CLIENT_SECRET --env production
   pnpm exec wrangler secret put PROTOELN_SITE_ADMINS --env production
   pnpm exec wrangler secret put PROTOELN_FILES_ACCESS_KEY_ID --env production
   pnpm exec wrangler secret put PROTOELN_FILES_SECRET_ACCESS_KEY --env production
   ```

6. **Until launch**, protect protoeln.org with Cloudflare Access, as staging is (see "Who can
   reach staging"), and remove that protection to launch.
7. **Release tags:** in GitLab, protect tags matching `v*` (Settings, then Repository, then
   Protected tags), so that CI can use the Cloudflare token for them.

### Releasing

Tag a commit on main with its version, and push the tag:

```sh
git tag -a v0.1.0 -m "ProtoELN 0.1.0"
git push origin v0.1.0
```

GitLab CI runs every check, then deploys it to protoeln.org (the `deploy-production` job). The
footer then shows "Version 0.1.0".

Five minutes later, the `smoke-production` job checks the site as a visitor would see it: that the
website and the API are both on the new commit, that an address with no page answers 404 with the
site's page, that the API can read the database, that there are entries to show, and that the site
is read-only. If it fails, the pipeline does too, but the release stays live: look at the job's
log, then fix it or roll back. The same check can be run by hand, from anywhere that has Node.js:

```sh
just smoke-test https://protoeln.org --demo
```

### Rolling back

GitLab keeps a list of each site's deployments, and can deploy any earlier one again:

1. Go to Operate, then Environments, and choose `production` (or `staging`).
2. Find the deployment to go back to, and check its commit.
3. Choose Rollback environment beside it. GitLab runs that deployment's own job again, which takes a
   minute or two.
4. Check the commit in the page footer, and at `/api/v1/health` (nothing older than version 0.1.10
   reports one there). The API can take some minutes to change.

To go forward again, do the same with the newer deployment. A rollback changes only the code and the
settings in `wrangler.jsonc`: the database, the files, the secrets and the site's address stay as they
are. So if a release has changed how data is stored, check that the older code can still read it.

Versions 0.1.9 and earlier list the site's address in `wrangler.jsonc`, which CI's token can't set. Going
back to one of them works, but its job ends with an error about a zone that "does not exist on your
account", after the older code is already live.
