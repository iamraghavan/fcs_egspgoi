# Browser DevTools testing

Google's official [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) is available as a Codex plugin. Install it in a new Codex environment with:

```powershell
codex plugin marketplace add ChromeDevTools/chrome-devtools-mcp
codex plugin add chrome-devtools-mcp@chrome-devtools-plugins
```

Restart Codex after installation so its browser tools and skills become available. Use a separate browser profile and the local test stack when inspecting account storage.

Run the repeatable storage and background service audit:

```powershell
cd frontend
npm run test:e2e -- --project=chromium-desktop tests/e2e/browser-storage.spec.ts
```

Playwright starts the frontend on port 9002 and an isolated API on port 5050. The API uses fake credentials and DynamoDB Local on port 8001. The browser test checks the console credit, localStorage, sessionStorage, IndexedDB database names, cookie flags, Cache Storage, and the notification preview service worker. It checks that sign-out removes the session token and that API responses are not kept in Cache Storage. The audit prints storage names only; it does not print token or cookie values.

For a manual check in Chrome DevTools, open **Application** to inspect Storage, IndexedDB, Cookies, Cache Storage, and Service Workers. Open **Console** to see the CreditWise developer credit, and **Network** to confirm API requests go to the intended test server.
