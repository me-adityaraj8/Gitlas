# ReadTheRepo frontend

React + TypeScript + Vite + Tailwind CSS.

```bash
npm install
npm run dev        # http://localhost:5173 (proxies /api to the backend on :8000)
npm test           # Vitest
npm run lint       # oxlint
npm run build      # type-check and build to dist/
```

Set `VITE_API_URL` to the backend's public URL for production builds (see `.env.example`).
