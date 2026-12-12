import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { LocalStudio } from "../server/local.ts";
import { application } from "../server/app.ts";
import type { Command, Snapshot } from "../src/types.ts";
import type { Drawing } from "../server/render.ts";

function create(
  prompt = "An orange boat at sea",
): Extract<Command, { action: "create" }> {
  return {
    action: "create",
    key: randomUUID(),
    brief: { prompt, format: "Auto", ratio: "4:5" },
  };
}
const tmp = () => mkdtempSync(join(tmpdir(), "take-two-"));
async function finish(state: Snapshot) {
  for (let i = 0; i < 100 && state.phase !== "finished"; i++) await sleep(10);
  assert.equal(state.status, "completed", state.error);
}

test("a short local prompt asks once, recovers its answer, and reuses the chosen PNG and ratio", async (t) => {
  const folder = tmp();
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const draws: Drawing[] = [];
  const local = new LocalStudio(async (drawing) => {
    draws.push(drawing);
    writeFileSync(drawing.output, "fixture");
  }, folder);
  const cmd = create("Yellow sailboat");
  const state = local.execute(cmd);
  assert.equal(state.phase, "waiting_for_input");
  assert.equal(draws.length, 0);
  const answer: Command = {
    action: "answer",
    id: state.id,
    input: "style",
    key: randomUUID(),
    answer: {
      kind: "answers",
      answers: [{ question_id: "medium", selected_option_ids: ["paint"] }],
    },
  };
  local.execute(answer);
  local.execute(answer);
  await finish(state);
  assert.equal(local.execute(cmd).id, state.id);
  assert.equal(draws.length, 1);
  assert.match(draws[0].prompt, /Watercolor/);
  const edit = create("Shift the sky to midnight blue");
  edit.brief.artifact = state.media[0].id;
  edit.brief.ratio = "Auto";
  const revision = local.execute(edit);
  await finish(revision);
  assert.equal(draws[1].original, draws[0].output);
  assert.equal(draws[1].prompt, edit.brief.prompt);
  assert.equal(draws[1].ratio, "4:5");
  assert.notEqual(revision.media[0].id, state.media[0].id);
  assert.equal(local.image("../secret"), undefined);
  assert.throws(() =>
    local.execute({
      ...cmd,
      brief: { ...cmd.brief, prompt: "something else" },
    }),
  );
});

test("cancelling a queued local render keeps the GPU free for the active one", async (t) => {
  const folder = tmp();
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  let count = 0;
  const local = new LocalStudio(async () => {
    count++;
    await sleep(20);
  }, folder);
  const first = local.execute(create());
  const second = local.execute(create());
  local.execute({ action: "cancel", id: second.id });
  await finish(first);
  assert.equal(second.status, "cancelled");
  assert.equal(count, 1);
});

test("local mode never sends a fal request, even when given a key", async (t) => {
  const folder = tmp();
  let calls = 0;
  const server = application(
    "unused-key",
    async () => {
      calls++;
      throw Error("Network attempt");
    },
    new LocalStudio(async () => {}, folder),
  ).listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
    rmSync(folder, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.once("listening", () => resolve(true)));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const url = "http://127.0.0.1:" + addr.port + "/api/";
  const send = (path: string, data: unknown) =>
    fetch(url + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  assert.deepEqual(await (await fetch(url + "status")).json(), {
    live: true,
    local: true,
  });
  assert.equal((await send("connect", { key: "do-not-transmit" })).status, 409);
  assert.equal((await send("turn", create())).status, 404);
  const video = create();
  video.brief.format = "Video";
  assert.equal((await send("local/turn", video)).status, 400);
  assert.equal((await send("local/turn", create("A sailboat"))).status, 200);
  assert.equal(calls, 0);
});
