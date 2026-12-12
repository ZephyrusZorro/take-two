import type {
  AgentClient,
  AgentRequest,
  AgentResponseView,
} from "@fal-ai/client";
import { z } from "zod";
import type { Brief, Command, Media, Snapshot } from "../src/types.ts";

const id = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((s) => !/[\r\n\/]/.test(s) && s !== "." && s !== "..");
const key = z.uuid();
const imageLink = z
  .url({ protocol: /^https$/ })
  .max(4096)
  .refine((value) => {
    const u = new URL(value);
    return (
      !u.username &&
      !u.password &&
      u.hostname.includes(".") &&
      !/^(localhost\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)|\.(local|localhost)$/.test(
        u.hostname,
      )
    );
  });
const selection = z
  .object({
    question_id: id,
    selected_option_ids: z
      .array(id)
      .max(20)
      .refine((ids) => new Set(ids).size === ids.length),
    text: z.string().trim().max(2000).optional(),
  })
  .refine((a) => a.selected_option_ids.length || a.text);
export const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    key,
    brief: z
      .object({
        prompt: z.string().trim().min(1).max(5000),
        conversation: id.optional(),
        artifact: id.optional(),
        reference: imageLink.optional(),
        ratio: z.enum(["Auto", "1:1", "4:5", "16:9", "9:16", "3:2"]),
        format: z.enum(["Auto", "Image", "Video"]),
      })
      .refine((b) => !b.artifact || (!!b.conversation && !b.reference)),
  }),
  z.object({
    action: z.literal("answer"),
    key,
    id,
    input: id,
    answer: z.union([
      z.object({
        kind: z.literal("approval"),
        decision: z.enum(["approve", "reject"]),
      }),
      z.object({
        kind: z.literal("answers"),
        answers: z.array(selection).min(1).max(20),
      }),
    ]),
  }),
  z.object({ action: z.literal("read"), id }),
  z.object({ action: z.literal("cancel"), id }),
]);

export function toRequest(b: Brief): AgentRequest {
  const text = [
    b.prompt,
    b.format === "Auto" ? "" : "Output: one " + b.format.toLowerCase() + ".",
    b.ratio === "Auto" ? "" : "Aspect ratio: " + b.ratio + ".",
  ]
    .filter(Boolean)
    .join("\n");
  const request: AgentRequest = {
    input: text,
    conversation: b.conversation,
    fal: { on_ambiguity: "ask" },
  };
  if (b.artifact || b.reference)
    request.input = [
      {
        role: "user",
        content: [
          { type: "input_text", text },
          b.artifact
            ? { type: "fal.input_artifact", artifact_id: b.artifact }
            : { type: "input_image", image_url: b.reference! },
        ],
      },
    ];
  return request;
}

// The SDK derives media and pending inputs via non-enumerable getters.
export function present(r: AgentResponseView): Snapshot {
  const media: Media[] = [];
  for (const artifact of r.artifacts) {
    const files =
      artifact.files?.filter(
        (f) =>
          /^https:\/\//i.test(f.url) && /^(image|video)\//i.test(f.mime_type),
      ) ?? [];
    const candidates = artifact.media_type
      ? files.filter((f) => f.mime_type.startsWith(artifact.media_type + "/"))
      : files;
    const file =
      candidates.find((f) =>
        ["original", "primary", "output"].includes(f.role),
      ) ??
      candidates.find((f) => !/(thumb|preview|poster)/i.test(f.role)) ??
      candidates[0];
    if (file)
      media.push({
        id: artifact.id,
        url: file.url,
        type: file.mime_type.startsWith("video/") ? "video" : "image",
      });
  }
  const ops = r.output.filter((item) => item.type === "fal.operation");
  const current = ops.find(
    (o) => o.status === "in_progress" || o.status === "queued",
  );
  const blocks = r.output
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content)
    .filter((c) => c.type === "fal.block")
    .map((c) => c.fallback_text);
  const issue = r.error ?? ops.find((o) => o.status === "failed")?.error;
  let error = issue?.message;
  if (!error && ["incomplete", "failed"].includes(r.status))
    error =
      "The agent stopped before finishing. You can adjust the request and try again.";
  if (r.fal.pending_submission)
    error =
      "Your answer was saved, but the task did not resume. Retry this answer.";
  return {
    id: r.id,
    conversation: r.fal.conversation_id,
    status: r.status,
    phase: r.fal.phase,
    text: [r.output_text, ...blocks].filter(Boolean).join("\n\n"),
    media,
    pending: r.pending_inputs,
    activity:
      current?.progress?.message ||
      current?.name ||
      (r.fal.phase === "queued"
        ? "Queued at fal"
        : r.fal.phase === "cancelling"
          ? "Stopping…"
          : "Working on your brief"),
    error,
    retryAnswer: !!r.fal.pending_submission,
  };
}

export async function run(api: AgentClient["responses"], cmd: Command) {
  const options = { timeoutMs: 25000 };
  switch (cmd.action) {
    case "create":
      return present(
        await api.create(toRequest(cmd.brief), {
          ...options,
          idempotencyKey: cmd.key,
        }),
      );
    case "answer":
      return present(
        await api.answer(
          cmd.id,
          { input_request_id: cmd.input, answer: cmd.answer },
          { ...options, idempotencyKey: cmd.key },
        ),
      );
    case "read":
      return present(await api.retrieve(cmd.id, options));
    case "cancel":
      return present(await api.cancel(cmd.id, options));
  }
}
