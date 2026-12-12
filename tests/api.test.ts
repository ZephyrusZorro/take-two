import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createFalClient } from "@fal-ai/client";
import { application } from "../server/app.ts";
import { command, toRequest, run } from "../server/agent.ts";
import type { Brief } from "../src/types.ts";

const brief: Brief = {
  prompt: "A tin toy boat",
  format: "Image",
  ratio: "4:5",
};
const key = randomUUID();
const base = {
  id: "resp_1",
  status: "in_progress",
  usage: null,
  error: null,
  output: [],
  fal: {
    conversation_id: "chat_1",
    phase: "running",
    sequence_number: 1,
    pending_input_ids: [],
    final_artifact_ids: [],
  },
};
const question = {
  type: "fal.input_request",
  id: "input_1",
  kind: "clarification",
  status: "pending",
  prompt: "Pick a finish",
  questions: [
    {
      id: "q1",
      text: "Color?",
      options: [],
      multiple: false,
      allow_text: true,
    },
  ],
};
const waiting = {
  ...base,
  output: [question],
  fal: {
    ...base.fal,
    phase: "waiting_for_input",
    pending_input_ids: ["input_1"],
  },
};
const media = {
  type: "fal.artifact",
  id: "art_1",
  kind: "media",
  media_type: "video",
  revision: 1,
  files: [
    {
      role: "poster",
      mime_type: "image/jpeg",
      url: "https://example.org/poster.jpg",
    },
    {
      role: "original",
      mime_type: "video/mp4",
      url: "https://example.org/boat.mp4",
    },
  ],
};
const done = {
  ...base,
  output: [
    media,
    {
      type: "message",
      id: "m",
      content: [{ type: "output_text", text: "Ready" }],
    },
  ],
  status: "completed",
  fal: { ...base.fal, phase: "finished", sequence_number: 4 },
};

test("a revision points to an exact artifact, in its own conversation", () => {
  assert.deepEqual(
    toRequest({ ...brief, conversation: "chat_1", artifact: "art_1" }),
    {
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: "A tin toy boat\nOutput: one image.\nAspect ratio: 4:5.",
            },
            { type: "fal.input_artifact", artifact_id: "art_1" },
          ],
        },
      ],
      conversation: "chat_1",
      fal: { on_ambiguity: "ask" },
    },
  );
});
test("rejects unsafe references and invalid input before hitting fal", () => {
  const valid = { action: "create", key, brief };
  assert.ok(command.safeParse(valid).success);
  for (const reference of [
    "http://example.org",
    "https://127.0.0.1",
    "https://user:password@example.org",
    "data:image/png,abc",
  ]) {
    assert.equal(
      command.safeParse({ ...valid, brief: { ...brief, reference } }).success,
      false,
    );
  }
  assert.equal(
    command.safeParse({ ...valid, brief: { ...brief, prompt: " " } }).success,
    false,
  );
  assert.equal(
    command.safeParse({ ...valid, brief: { ...brief, artifact: "orphan" } })
      .success,
    false,
  );
});
test("real SDK transport recovers a lost receipt, answers the same response and reads the video", async () => {
  const calls: Request[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    calls.push(request);
    if (calls.length === 1) throw new Error("Simulated connection loss");
    return Response.json([null, base, waiting, base, done][calls.length - 1]);
  };
  const api = createFalClient({
    credentials: "test-only",
    fetch,
    retry: { maxRetries: 0 },
  }).agent.responses;
  const create = { action: "create" as const, key, brief };
  await assert.rejects(run(api, create));
  const accepted = await run(api, create);
  assert.equal(accepted.id, "resp_1");
  assert.equal(calls[0].headers.get("Idempotency-Key"), key);
  assert.equal(calls[1].headers.get("Idempotency-Key"), key);
  assert.deepEqual(await calls[0].json(), await calls[1].json());
  const snapshot = await run(api, { action: "read", id: accepted.id });
  assert.equal(snapshot.pending[0].prompt, "Pick a finish");
  await run(api, {
    action: "answer",
    id: snapshot.id,
    key: randomUUID(),
    input: snapshot.pending[0].id,
    answer: {
      kind: "answers",
      answers: [{ question_id: "q1", selected_option_ids: [], text: "Blue" }],
    },
  });
  assert.match(calls[3].url, /responses\/resp_1\//);
  assert.equal(
    ((await calls[3].json()) as { input_request_id: string }).input_request_id,
    "input_1",
  );
  const result = await run(api, { action: "read", id: snapshot.id });
  assert.equal(result.text, "Ready");
  assert.equal(result.media[0].url, "https://example.org/boat.mp4");
  assert.equal(result.media[0].type, "video");
});
test("a failed response can still deliver a usable image", async () => {
  const api = createFalClient({
    credentials: "test-only",
    fetch: async () =>
      Response.json({
        ...done,
        status: "failed",
        error: { code: "failed", message: "Second result failed" },
        output: [
          {
            ...media,
            media_type: "image",
            files: [
              {
                role: "original",
                mime_type: "image/png",
                url: "https://example.org/first.png",
              },
            ],
          },
        ],
      }),
  }).agent.responses;
  const result = await run(api, { action: "read", id: "resp_1" });
  assert.equal(result.media[0].type, "image");
  assert.equal(result.error, "Second result failed");
});
test("loopback API blocks cross-origin writes and never fabricates media without a key", async (t) => {
  const server = application("").listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await new Promise((resolve) => server.once("listening", () => resolve(true)));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const url = "http://127.0.0.1:" + addr.port + "/api/turn";
  const options = {
    method: "POST",
    body: JSON.stringify({ action: "create", key, brief }),
    headers: { "Content-Type": "application/json" },
  };
  assert.equal((await fetch(url, options)).status, 503);
  assert.equal(
    (
      await fetch(url, {
        ...options,
        headers: { ...options.headers, Origin: "https://example.org" },
      })
    ).status,
    403,
  );
  assert.equal((await fetch(url, { ...options, body: "{}" })).status, 400);
});
test("approvals stay explicit and cancellation targets the accepted response", async () => {
  const calls: Request[] = [];
  const input = {
    type: "fal.input_request",
    id: "input_1",
    kind: "approval",
    status: "pending",
    prompt: "Generate a clip?",
    target: { item_id: "item", revision: 1 },
    accepted_answers: ["approve", "reject"],
  };
  const api = createFalClient({
    credentials: "test-only",
    fetch: async (url, init) => {
      const request = new Request(url, init);
      calls.push(request);
      if (request.method === "GET")
        return Response.json({ ...waiting, output: [input] });
      if (request.url.endsWith("/cancel"))
        return Response.json({ ...done, status: "cancelled", output: [] });
      return Response.json(base);
    },
  }).agent.responses;
  const r = await run(api, { action: "read", id: "resp_1" });
  assert.equal(r.pending[0].kind, "approval");
  assert.equal(calls.length, 1);
  await run(api, {
    action: "answer",
    key,
    id: r.id,
    input: r.pending[0].id,
    answer: { kind: "approval", decision: "reject" },
  });
  assert.deepEqual(await calls[1].json(), {
    input_request_id: "input_1",
    answer: { kind: "approval", decision: "reject" },
  });
  assert.equal(
    (await run(api, { action: "cancel", id: r.id })).status,
    "cancelled",
  );
  assert.match(calls[2].url, /responses\/resp_1\/cancel$/);
});
test("a public reference becomes an image part", () => {
  const reference = "https://example.org/boat.jpg";
  const request = toRequest({ ...brief, reference });
  assert.ok(Array.isArray(request.input));
  assert.deepEqual(request.input[0].content[1], {
    type: "input_image",
    image_url: reference,
  });
});
test("sample edits have distinct identities and never handle arbitrary requests", async () => {
  const { matchSample, starters } = await import("../src/samples.ts");
  assert.equal(matchSample(brief), undefined);
  const first = matchSample({ ...brief, prompt: starters[0].prompt })!.media[0];
  const second = matchSample({
    ...brief,
    prompt: "Black and white",
    artifact: first.id,
  })!.media[0];
  assert.notEqual(first.id, second.id);
  assert.match(second.filter!, /grayscale/);
});
test("a rejected preset leaves samples available and only a verified replacement can create a task", async (t) => {
  const invalid = "test-rejected";
  const valid = "test-approved";
  const calls: Request[] = [];
  const app = application(invalid, async (url, init) => {
    const request = new Request(url, init);
    calls.push(request);
    if (request.headers.get("authorization") === "Key " + invalid)
      return Response.json(
        { error: { message: "Wrong preset" } },
        { status: 403 },
      );
    assert.equal(request.headers.get("authorization"), "Key " + valid);
    if (request.url.endsWith("/agent/models/agent"))
      return Response.json({ models: [] });
    return Response.json({
      ...done,
      output: [
        {
          ...media,
          media_type: "image",
          files: [
            {
              role: "original",
              url: "https://example.org/boat.png",
              mime_type: "image/png",
            },
          ],
        },
      ],
    });
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await new Promise((resolve) => server.once("listening", () => resolve(true)));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const path = "http://127.0.0.1:" + addr.port + "/api/";
  const post = async (endpoint: string, payload: unknown) =>
    fetch(path + endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  const status = await (await fetch(path + "status")).json();
  assert.equal(status.live, false);
  assert.match(status.issue, /AGENT/);
  assert.equal((await post("connect", { key: valid })).status, 200);
  const response = await post("turn", { action: "create", key, brief });
  const returned = await response.json();
  assert.equal(returned.media[0].url, "https://example.org/boat.png");
  assert.ok(!JSON.stringify(returned).includes(valid));
  assert.equal(calls.at(-1)?.headers.get("idempotency-key"), key);
});
test("account locks and preset errors are distinct, and a recheck never starts a generation", async (t) => {
  let locked = true;
  let count = 0;
  const app = application("server-key-fixture", async (url, init) => {
    const request = new Request(url, init);
    assert.equal(
      request.headers.get("authorization"),
      "Key server-key-fixture",
    );
    assert.equal(request.method, "GET");
    assert.match(request.url, /models\/agent$/);
    count++;
    return locked
      ? Response.json(
          { error: { message: "Account is locked" } },
          { status: 403 },
        )
      : Response.json({ models: [] });
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await new Promise((resolve) => server.once("listening", () => resolve(true)));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const path = "http://127.0.0.1:" + addr.port + "/api/";
  const status = await (await fetch(path + "status")).json();
  assert.equal(status.live, false);
  assert.match(status.issue, /locked/);
  assert.doesNotMatch(JSON.stringify(status), /server-key-fixture|AGENT/);
  locked = false;
  const response = await fetch(path + "connect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ recheck: true }),
  });
  assert.deepEqual(await response.json(), { live: true });
  assert.deepEqual(await (await fetch(path + "status")).json(), { live: true });
  assert.equal(count, 2);
});
