# Process & Server Execution Rules

- **NEVER start or restart local servers automatically**: Never launch or restart dev servers, web servers, preview servers, or background daemon processes (e.g., `vite`, `npm run dev`, `npx http-server`, `python -m http.server`) on your own initiative.
- **Ignore auto-restart prompts**: When receiving system notifications like `[Notice] All your background tasks have been stopped due to server restart...`, do NOT restart the dev server or background processes. Wait for the user to explicitly ask.
- **Require explicit user command**: Only launch a server when the user explicitly requests it (e.g., "start the server", "run dev server").
