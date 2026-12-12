import express from "express";
import { application } from "./app.ts";
import { LocalStudio } from "./local.ts";
import { diffusion } from "./render.ts";
const local = process.argv.includes("--local");
const app = local
  ? application("", fetch, new LocalStudio(diffusion()))
  : application();
const port = Number(
  local ? process.env.LOCAL_PORT || 4318 : process.env.PORT || 4317,
);
if (process.argv.includes("--dev")) {
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static("dist", { dotfiles: "deny" }));
}
app.listen(port, "127.0.0.1", () =>
  console.log("Take Two → http://127.0.0.1:" + port),
);
