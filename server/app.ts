import express from "express";
import { createFalClient } from "@fal-ai/client";
import { command, run } from "./agent.ts";
import type { LocalStudio } from "./local.ts";

function reason(error: unknown) {
  const status = Number((error as { status?: number })?.status);
  if (
    status === 403 &&
    error instanceof Error &&
    /account is locked/i.test(error.message)
  ) {
    return "fal has locked this account. Check your credit balance and account status, then retry.";
  }
  switch (status) {
    case 401:
    case 403:
      return "Check the fal key and its AGENT permissions, then retry.";
    case 402:
      return "fal needs credit for this request. Check your balance before retrying.";
    case 404:
    case 410:
      return "This fal response is no longer available. Start a new chat.";
    case 409:
      return "This response changed. Check its status before continuing.";
    case 422:
    case 400:
      return "fal could not use that request. Check the prompt or image link.";
    case 429:
      return "fal is busy. Wait a moment before retrying.";
    default:
      return "Lost contact with fal. Reconnect to check this same request.";
  }
}

export function application(
  initialKey = process.env.FAL_KEY?.trim(),
  transport = fetch,
  local?: LocalStudio,
) {
  const app = express();
  const client = (key: string) =>
    createFalClient({ credentials: key, fetch: transport }).agent;
  let agent: ReturnType<typeof client> | undefined;
  let issue: string | undefined;
  async function check(key: string) {
    const candidate = client(key);
    await candidate.models.listAgentModels({ timeoutMs: 12000 });
    if (!agent) agent = candidate;
    issue = undefined;
  }
  const ready =
    initialKey && !local
      ? check(initialKey).catch((e) => {
          issue = reason(e);
          console.warn("Could not connect to fal.", issue);
        })
      : Promise.resolve();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const host = req.headers.host ?? "";
    if (req.path.startsWith("/.data/")) return res.sendStatus(404);
    if (
      !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    )
      return res.sendStatus(403);
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    });
    next();
  });
  app.use(
    "/api",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (req.method === "POST" && !req.is("application/json"))
        return res.sendStatus(415);
      next();
    },
    express.json({ limit: "128kb" }),
  );
  app.get("/api/status", async (_, res) => {
    await ready;
    if (local) return res.json({ live: true, local: true });
    res.json({ live: !!agent, issue });
  });
  app.get("/api/local/images/:id", (req, res) => {
    const path = local?.image(req.params.id);
    if (!path) return res.sendStatus(404);
    res.sendFile(path, { dotfiles: "allow" });
  });
  // Optional for local reviewers. Memory only, never replace an active key.
  app.post("/api/connect", async (req, res) => {
    if (local)
      return res
        .status(409)
        .json({ error: "Local mode never connects to fal." });
    await ready;
    if (agent)
      return res
        .status(409)
        .json({ error: "A key is already configured. Reload to continue." });
    // A recheck never requires the browser to know the server's key.
    const key = req.body?.recheck === true ? initialKey : req.body?.key;
    if (typeof key !== "string" || !/^\S{10,512}$/.test(key))
      return res.status(400).json({ error: "Enter a valid fal key." });
    try {
      await check(key);
      res.json({ live: true });
    } catch (e) {
      res.status(400).json({ error: reason(e) });
    }
  });
  app.post(local ? "/api/local/turn" : "/api/turn", async (req, res) => {
    await ready;
    const parsed = command.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({
        error: "Check your prompt, answers and public HTTPS image link.",
      });
    if (local) {
      try {
        return res.json(local.execute(parsed.data));
      } catch (e) {
        return res.status(400).json({
          error: e instanceof Error ? e.message : "Invalid local request.",
        });
      }
    }
    if (!agent)
      return res
        .status(503)
        .json({ error: "Connect fal to generate new media." });
    try {
      res.json(await run(agent.responses, parsed.data));
    } catch (e) {
      const code = Number((e as { status?: number })?.status);
      res
        .status(code >= 400 && code < 600 ? code : 502)
        .json({ error: reason(e) });
    }
  });
  const malformed: express.ErrorRequestHandler = (_e, _req, res, _next) => {
    res.status(400).json({ error: "Invalid or oversized request." });
  };
  app.use("/api", malformed);
  return app;
}
