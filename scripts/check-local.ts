// Exercise the same HTTP routes as the browser. No fal credentials required.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { application } from "../server/app.ts";
import { LocalStudio } from "../server/local.ts";
import { diffusion } from "../server/render.ts";
import type { Snapshot, Command } from "../src/types.ts";

const engine = new LocalStudio(diffusion());
const server = application("", fetch, engine).listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert(address && typeof address === "object");
const url = "http://127.0.0.1:" + address.port;
async function turn(command: Command): Promise<Snapshot> {
  const res = await fetch(url + "/api/local/turn", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(command),
  });
  assert.equal(res.status, 200);
  return res.json();
}
async function render(prompt: string, previous?: Snapshot) {
  let result = await turn({
    action: "create",
    key: randomUUID(),
    brief: {
      format: "Image",
      ratio: "Auto",
      prompt,
      conversation: previous?.conversation,
      artifact: previous?.media[0].id,
    },
  });
  let last = "";
  while (result.phase !== "finished") {
    assert.notEqual(result.phase, "waiting_for_input");
    if (last !== result.activity) console.log((last = result.activity));
    await sleep(800);
    result = await turn({ action: "read", id: result.id });
  }
  assert.equal(result.status, "completed", result.error);
  const response = await fetch(url + result.media[0].url);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /image\/png/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(bytes.readUInt32BE(16), 512);
  assert.equal(bytes.readUInt32BE(20), 512);
  console.log("Verified", engine.image(result.id), bytes.length, "bytes");
  return { result, bytes };
}
try {
  const first = await render(
    "A single red lighthouse on a rocky island, emerald ocean waves, cream clouds, vivid blue sky, vintage travel poster illustration, bold shapes, screen print",
  );
  const second = await render(
    "Watercolor painting of a red lighthouse on the coast at sunset, glowing orange sky, golden reflections on the sea, loose brushwork on textured paper",
    first.result,
  );
  assert.equal(first.result.conversation, second.result.conversation);
  assert.notDeepEqual(first.bytes, second.bytes);
  console.log("Two distinct local images returned in one conversation.");
} finally {
  server.close();
}
