# Contributing to BeepSnare

Bug reports, ideas and pull requests are welcome.

## Run and test

```bash
npx serve .
node test/engine.test.js
```

The browser test needs Google Chrome:

```bash
npm i --no-save playwright-core
node test/browser.test.js
```

## Style

- Plain HTML, CSS and JavaScript. No framework, no build step, nothing loaded from other servers.
- Sound stays on the user's device.
- It must work with a finger on a phone as well as with a mouse and keyboard.
- A change to the detector needs a test in `test/engine.test.js`.
- Only describe what you really tested, and update `README.md` and `CHANGELOG.md` when something changes.

## Privacy reminder

Listen to a clip before you attach it to an issue. It holds the seconds before the beep and may contain voices.

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
