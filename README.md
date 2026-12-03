# Credit

A private credit-report dashboard for one person. It is a static site. The report is decrypted in the browser and is never sent to a server, because there is no server.

The deployed site is a GitHub Pages project site:

**https://smmeyer83.github.io/Credit/**

## Repository and GitHub Pages settings

The public repository is `smmeyer83/Credit` (capital C). Do not put this app in the user-site repository `smmeyer83.github.io`. A project site is what produces the `/Credit/` path.

| Setting | Value |
| --- | --- |
| Owner | `smmeyer83` |
| Repository name | `Credit` |
| Visibility | Public. A free GitHub Pages site is public even if the repo is private, and a private repo cannot publish Pages on a free user account. |
| Default branch | `main` |
| Pages source | Settings → Pages → Build and deployment → **GitHub Actions** |
| Custom domain | None |
| Actions secrets | Do not add the passphrase. The workflow must never see it. |

The workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) runs on every push to `main`. It tests, builds `dist/`, and deploys **only that folder**. `encrypt.html` is a second build page, served at `/Credit/encrypt.html`, and it is not linked from the app.

GitHub serves `dist/` at `https://smmeyer83.github.io/Credit/`. The manifest `id`, `start_url`, and `scope` are `/Credit/`. Icons, the service worker, and `data.enc.json` are under that path too. A file named `.nojekyll` is included so Pages does not run Jekyll.

Pages cannot set HTTP headers. The HTML itself sends `noindex`, a referrer policy, and a Content-Security-Policy. Crawlers read `robots.txt` from the **user site**, not from the project. In `smmeyer83.github.io`, add:

```
User-agent: *
Disallow: /Credit/
```

The project also ships `robots.txt` and a noindex meta tag.

## Publish

1. Push this project to `main` on `smmeyer83/Credit`.
2. Open Settings → Pages and set the source to GitHub Actions. The first run may ask you to allow the `github-pages` environment. Re-run the workflow after saving.
3. Wait until the Action is green.
4. Open https://smmeyer83.github.io/Credit/ . You should see the passphrase screen, with no Chrome address bar after you install it.

To publish a new report later, encrypt it on your computer (below), commit **only** `public/data.enc.json`, and push `main`. Do not commit `private/`, a plaintext snapshot, or the passphrase. Do not put the passphrase in the workflow, an issue, or a commit message.

## Security

Anyone who can open the URL can download `data.enc.json`. The passphrase is the only thing that protects the report. Use a long sentence you do not use anywhere else. The sample passphrase below is public and only opens the fictional file.

- Encryption is PBKDF2-SHA256 with 600000 iterations and AES-256-GCM. Each file gets a random 16-byte salt and a random 12-byte IV. The WebCrypto tag is 16 bytes and is appended to the ciphertext.
- The app refuses an envelope with fewer than 600000 iterations.
- The passphrase is UTF-8, case-sensitive, and is not trimmed.
- Decryption runs in WebKit on the phone (Chrome on iPhone uses WebKit). The passphrase is not uploaded.
- The passphrase and the decrypted report are not written to `localStorage`, `sessionStorage`, IndexedDB, or cookies. The service worker caches the app shell and the encrypted file so the site can open offline.
- Leaving the app covers the screen immediately. It locks after 3 minutes away, including when iOS has frozen timers.
- If iOS restores the page from memory, the page reloads onto the passphrase screen.
- The app does not use desktop-Chrome-only APIs (`beforeinstallprompt`, the File System Access API, `userAgentData`). Those are missing in the WebKit engine that Chrome on iPhone uses.

Envelope shape:

```json
{
  "v": 1,
  "kdf": "PBKDF2-SHA256",
  "iterations": 600000,
  "cipher": "AES-256-GCM",
  "salt": "base64, 16 bytes",
  "iv": "base64, 12 bytes",
  "ct": "base64 ciphertext with the GCM tag"
}
```

## Try the fictional sample

The file in the repo is invented. Creditors, amounts, addresses, and phone numbers are not real.

Sample passphrase: `sample-passphrase`

```bash
npm install
npm run dev
```

Open http://127.0.0.1:47321/Credit/ . A wrong passphrase shows an error. `sample-passphrase` opens the sample. After you replace `public/data.enc.json` with a real report, this passphrase stops working. Delete this paragraph then. Do not write your real passphrase here.

## Report format

`sample-data.json` is a complete fictional report. `schema/credit-report.schema.json` is the same contract the encrypt tools enforce. Dates are `YYYY-MM-DD`. Money is a number of dollars. Unknown fields are rejected, so a typo fails before you deploy it.

Top level: `asOf`, optional `sample` and `disclaimer`, `bureaus`, `disputes`, `phoneCalls`, `nextSteps`.

Each bureau: `name`, optional `score` (integer, `null`, or omitted) and `scoreModel`, `accounts.open` plus optional `closed` and `total`, `totalBalance`, `negativeItems`, `hardInquiries`, `softInquiries`, `unfamiliar`.

A negative item has `creditor`, `type`, `status`, optional `amount`, and optional dates `opened`, `reported`, `firstDelinquency`, `dropOff`.

A hard inquiry has `creditor` and `date`. A soft inquiry may also have `note`. Put only the notable soft inquiries in the file.

`unfamiliar` entries are `address`, `phone`, `employer`, or `name`, plus `value` and an optional `note`.

A dispute has `bureau`, `filed`, `status`, `items`, and optional `reference` and `expected`. Item status is usually `Under dispute`, `Removed`, or `Kept`.

A phone call has `who`, `reason`, and optional `phone`. `nextSteps` is an array of strings.

Put a real report at `private/report.json`. That directory is gitignored.

## Encrypt

### In the browser, on your computer

```bash
npm run dev
```

Open http://127.0.0.1:47321/Credit/encrypt.html or https://smmeyer83.github.io/Credit/encrypt.html . This page is not linked from the app. Confirm the passphrase, paste the JSON or choose a file, and download `data.enc.json`. Replace `public/data.enc.json` with that download.

### On the command line

The passphrase is read from the environment, not from arguments.

```bash
CREDIT_PASSPHRASE='a long sentence only you know' \
  node scripts/encrypt.mjs --in private/report.json --out public/data.enc.json
```

Then `git add public/data.enc.json`, commit, and push `main`. Check `git status` before you commit and make sure the plaintext file is not staged.

`npm run build` fails if `dist/` contains the plaintext sample or the sample passphrase.

## Add it from Chrome on iPhone

iOS 16.4 or later. Chrome on iPhone uses WebKit, including for an icon added from Chrome's share button. The Home Screen app gets the manifest, the Apple web-app meta tags, the touch icon, standalone display, WebCrypto, and the service worker.

1. Deploy first. The phone cannot use your computer's localhost. The address has to be HTTPS.
2. In Chrome on the iPhone, open **https://smmeyer83.github.io/Credit/** exactly. Do not add the user-site root.
3. Tap the Share button at the right of the address bar (the square with an arrow).
4. Scroll the share sheet and tap **Add to Home Screen**.
5. The name should be Credit and the icon a light C on a dark square. Tap Add.
6. Open Credit from the Home Screen. It should fill the screen with no Chrome toolbar. If the toolbar is still there, confirm iOS is 16.4 or newer and that you added this HTTPS URL.
7. Enter the passphrase on the phone. Unlock can take a few seconds. It is checked on the device.
8. Open the installed app once while online before you count on offline use. After that, the cached encrypted file unlocks with the passphrase and no network.

Safari can install the same URL: Share, then Add to Home Screen. The standalone behavior is the same WebKit app.

## Develop

Node 20 or newer.

```bash
npm install
npm test          # types, sample decrypt, wrong passphrase, auto-lock, Pages paths
npm run build     # dist/ plus the service worker; fails if plaintext would ship
npm run preview   # http://127.0.0.1:47322/Credit/
```

`npm run icons` redraws the PNG icons. `npm run ui-check` needs the preview server and Chrome; it checks a wrong passphrase, the sample unlock, empty web storage, offline unlock, and that `sample-data.json` is not deployed.
