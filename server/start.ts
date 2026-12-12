import express from "express";
import { application } from "./app.ts";
const app = application();
const port = Number(process.env.PORT || 4317);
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
