# CodeMirrorSync — Agent Operating Standards

## Runtime & Package Manager
- **Package Manager / Runtime**: Bun (`bun run`, `bun add`, `bunx`)
- **Type Check**: `bun run check` (`tsc`)
- **Build**: `bun run build` (`vite build` + `esbuild` server bundle)
- **Dev Server**: `bun run dev` (`NODE_ENV=development tsx server/index.ts`)
- **DB Schema Push**: `bun run db:push` (`drizzle-kit push`, requires `DATABASE_URL`)

## Deployment Target
- **Vercel** (`vercel.json` + `api/index.ts` serverless entrypoint + `dist/public` static output)
- Required Vercel Environment Variables:
  - `DATABASE_URL` (PostgreSQL / Neon)
  - `BLOB_READ_WRITE_TOKEN` (Vercel Blob)
