import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Dev-only middleware that mirrors the Vercel serverless `/api/coach` function,
 * so `npm run dev` alone exercises the full You.com coaching loop without
 * needing `vercel dev`. Reads the same env vars from `.env`.
 */
function coachApiDevPlugin(env: Record<string, string>): Plugin {
  return {
    name: "coach-api-dev",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/coach", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
          // Imported lazily so edits to the core hot-reload during dev.
          const { runCoach } = await server.ssrLoadModule("/api/_coach-core.ts");
          const result = await runCoach(body, { ...process.env, ...env });
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(result));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: String((err as Error)?.message ?? err) }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), coachApiDevPlugin(env)],
    server: { port: 5173, host: true },
    build: { target: "es2021", sourcemap: false },
  };
});
