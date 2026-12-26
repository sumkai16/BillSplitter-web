# End-to-end tests

The tests run against a local Supabase, never a hosted one. They create users and bills and leave them there.

Start the database (Podman; with Docker, skip the first two lines):

```bash
systemctl --user start podman.socket
export DOCKER_HOST=unix://$XDG_RUNTIME_DIR/podman/podman.sock
npx supabase start -x studio,realtime,storage-api,imgproxy,edge-runtime,logflare,vector,postgres-meta,supavisor
```

Create `.env.local` (ignored by git, overrides `.env`) with values from `npx supabase status -o env`:

```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<ANON_KEY>
VITE_APP_URL=http://localhost:5173
SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY>
MAILPIT_URL=http://127.0.0.1:54324
```

Then run `npm run test:e2e`. Emails the app sends show up at http://127.0.0.1:54324.
