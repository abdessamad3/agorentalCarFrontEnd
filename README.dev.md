# Local frontend checks

Use Node 22 (`nvm use`) and the committed npm lockfile:

```sh
PUPPETEER_SKIP_DOWNLOAD=true npm ci
npm run check:types
npm run test:ci
npm run build
```

`test:ci` uses a headless Chrome/Chromium already installed on the machine. Set
`CHROME_BIN` to its executable when it is not in one of the usual Linux paths.
The `ChromeHeadlessCI` launcher disables the browser sandbox only when explicitly
selected for an isolated CI/container environment. Normal interactive `npm test`
keeps the standard browser mode.

For the backend's isolated local Docker stack on port 8088:

```sh
npm run start:local
```

This uses `proxy.local.json`. The existing proxy and production environment are
unchanged. This starts the current V1 interface; the Studio prototype remains a
separate design artifact until its implementation stages.

The GitHub Actions workflow runs type checks, browser tests and the production
build on pushes and pull requests. Creating the workflow locally does not run a
remote GitHub job or publish/deploy the application.

Production builds do not fetch Google Fonts while bundling. The existing CSS font import and system-font fallback remain in the browser; this does not claim offline font availability.
