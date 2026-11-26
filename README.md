# DropBridge

DropBridge shares files directly between browsers over WebRTC. It also includes password-protected shared text pads and a browser-only QR generator.

[Try the live demo](https://dropbridge-lime.vercel.app/)

## Quick start

Install **Node.js 20 or newer** and use a browser with WebRTC support.

```sh
git clone https://github.com/krxt-io/dropbridge.git
cd dropbridge
npm ci
npm start
```

Open **http://127.0.0.1:4173**. No account, environment variables, or cloud storage setup is required for local development. Use two tabs to try a file transfer. Shared pads work between tabs while the local server is running and reset when it restarts.

## What you can do

- **Send a file.** Choose one file up to 1 GB in Direct Send. Set or generate a transfer password and select **Start sending**. In another tab, open **Receive**, enter the same password, and connect. Save the file when delivery completes.
- **Edit a shared pad.** Open **Clipboard**, enter up to 24 KB of text, and set a password. Share the pad link and password separately. Editors can choose **Save changes** to publish an edit and **Load latest** to see updates. If there is a conflicting save, the editor keeps your draft. Hosted pads expire after 30 days without a save.
- **Create a QR code.** Use **QR Studio** to generate a PNG from text, a URL, or Wi-Fi details. The browser generates the image locally.
- **View recent transfers.** Activity shows up to 24 completed file transfers recorded in this browser.

For two physical devices, open the same HTTPS deployment on both and use the same local network. Keep both tabs open during delivery. Guest Wi-Fi isolation, VPNs, or firewalls can prevent direct connections. Interrupted transfers restart from the beginning. The receiver needs enough memory to buffer the file and space to save it.

## How it works

Direct Send uses a temporary rendezvous record so the browsers can find each other using the transfer password. The browser derives a session identifier and encrypts the WebRTC offers and answers before sending them to the connection service. A waiting session expires after 10 minutes. Once connected, file bytes travel over the ordered WebRTC data channel. The implementation does not use STUN or TURN relays.

Shared pads store one encrypted text document per pad in production. The browser uses Web Crypto with AES-GCM and a PBKDF2-derived key. A separate password-derived token authorizes writes, and revision checks prevent stale saves from overwriting newer edits. Anyone with the link and password can edit or delete the pad. Use a unique passphrase. Lost passwords cannot be recovered.

## Project layout

```text
public/       Browser pages, UI modules, styles, and visual assets
api/          Vercel handlers for pairing, shared pads, and retired routes
server/       Connection and pad services shared by local and hosted builds
scripts/      Local dev server and asset build
tests/unit/   Routes, encryption, pad revisions, and pairing authorization
tests/e2e/    Browser transfers, shared pads, and responsive UI flows
worker/       Asset-serving Worker used by the local build
```

## Run the checks

```sh
npm test
npm run build
npm run build:vercel
```

For browser tests, install Playwright and its Chromium browser locally, then leave `npm start` running in a separate terminal.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:e2e
npm run test:ui
npm run test:pads
```

Pass `-- --large` to the Direct Send test when also supplying the local URL to test a full 1 GB file:

```sh
npm run test:e2e -- http://127.0.0.1:4173 --large
```

## Deploy your own instance

1. Import your fork into Vercel. The checked-in `vercel.json` configures the routes and public assets.
2. Connect a **private Vercel Blob store** and configure `BLOB_READ_WRITE_TOKEN` in the deployment environment. The token stays on the server.
3. Deploy, then open Direct Send and Receive in separate tabs to check pairing. Create and reopen a Clipboard pad to check persistence.

The store holds encrypted pairing metadata and shared pad text. File transfers do not upload file bytes. The included Worker build serves UI assets; the hosted API handlers in this repository target Vercel.

## Contributing

Open an issue with reproduction steps, browser version, and whether you used two tabs or two devices. For a pull request, describe the change and include the checks you ran. Use sample files and passwords in reports.
