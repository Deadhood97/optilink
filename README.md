# OptiLink

A browser-only prototype for transferring small files between devices using QR codes. Open Send on a computer and Receive on a phone; the sender displays a looping sequence and the receiver collects and verifies it before download. Both modes remain available on either device.

The sender can display 1–9 QR codes at once. The receiver attempts to read multiple codes from one camera view, photo, or video sample. This is experimental: smaller codes may be harder to read, and physical performance is not yet validated.

## Run locally

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://localhost:8000`. Camera access requires localhost or HTTPS and permission; a phone on the local network normally needs HTTPS. There are no dependencies to install or build step. The app caches its static assets for offline use after its first successful online load. After changing cached assets, increment the cache version in `sw.js`. Finish or clear transfers in every tab before closing all tabs and reopening online to activate an update.

Use synthetic files and approved devices during pilot testing. Files are limited to 64 KiB, held in memory, and lost on reload. The visible QR codes do not provide confidentiality or authenticate a sender. Physical transfer and offline reopening should be checked on the actual devices.

## Checks

Run `node --test tests/*.test.cjs` for the included interface and offline-cache checks. Browser checks and physical device testing are still needed.
