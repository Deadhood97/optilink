# OptiLink

A browser-only prototype for transferring files between authorized devices using QR codes. Either device can send or receive. Files stay on the devices; no transfer network, account or upload is required.

## Run locally

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open `http://localhost:8000`. Camera and microphone access require permission and a secure context; a phone accessing a laptop over a LAN normally needs HTTPS. There are no dependencies to install or build step.

## Transfer

Select a file up to 128 KiB on the sender, prepare it, and scan with the receiving device. To try automatic sound-assisted recovery, enable sound feedback on both devices: the sender uses its microphone and the receiver uses its speaker. The sender displays a control QR and holds it while waiting for missing-frame feedback. The receiver verifies exact byte length and SHA-256 before enabling download. After the sender receives completion, keep the receiver pointed at the final acknowledgment QR to stop completion sounds.

Sound feedback is experimental. A successful selective transfer has been reported, but reliability, the current implementation and 128 KiB transfers need further physical testing in both directions. If feedback is missed, the app continues optical playback. Use approved devices and synthetic files for pilot testing. QR and sound signals are observable and do not authenticate the other device; they do not provide confidentiality. Both devices must use the updated app for files over 64 KiB. A 128 KiB file can require 274 frames; at 0.8 seconds per frame, a complete uninterrupted pass alone takes about 3 minutes 39 seconds.

The optional Transfer diagnostics panel keeps a bounded event log locally in the browser. It does not store microphone recordings or file contents. The app keeps incomplete and verified transfers in memory; closing or reloading the page loses that work.

## Offline setup and updates

On HTTPS or localhost, wait for Offline ready before going offline. The service worker caches static application assets, not file contents or raw audio. Offline reopening and media permissions must be tested on the actual devices. A ready update does not reload an active transfer automatically. Finish or clear transfers in every OptiLink tab, close the tabs, and reopen online to activate an update. Increment the cache version in `sw.js` when changing cached assets.

## Checks

Run `node --test tests/*.test.cjs`. Browser and physical-device tests are still needed; synthetic audio checks are not evidence of physical reliability.
