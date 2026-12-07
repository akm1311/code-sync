# CodeMirrorSync — Project Context

## Architecture
- **Frontend (`client/`)**: React 18, Vite, Tailwind CSS, Radix UI, Wouter, TanStack Query. Polls `/api/code` and `/api/files` over HTTP.
- **Backend (`server/`)**:
  - `server/app.ts`: Shared Express app factory (`createApp()`).
  - `server/routes.ts`: REST endpoints (`/api/code`, `/api/files`, `/api/files/upload`, `/api/files/:id`).
  - `server/storage.ts`: `DatabaseStorage` (Drizzle + `@neondatabase/serverless` when `DATABASE_URL` is set) with `MemStorage` fallback for local dev.
  - `server/index.ts`: Local dev/Node server entrypoint (`server.listen`).
- **Vercel Serverless (`api/index.ts`)**: Exports the Express `app` as a Vercel serverless function handler.
- **Shared Schema (`shared/schema.ts`)**: Drizzle PostgreSQL tables (`users`, `shared_code`, `shared_files`) and Zod validation schemas.
- **File Uploads**: Direct client-to-Vercel-Blob uploads via `@vercel/blob/client` (`ObjectUploader.tsx`) and `handleUpload` token exchange in `POST /api/files/upload`.
