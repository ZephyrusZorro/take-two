import { randomUUID } from "node:crypto";
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Brief, Command, Snapshot } from "../src/types.ts";
import { type Renderer } from "./render.ts";

type Job = {
  brief: Brief;
  state: Snapshot;
  controller: AbortController;
  answerKey?: string;
};
const styles = [
  { id: "photo", label: "Studio photo" },
  { id: "paint", label: "Watercolor" },
  { id: "film", label: "Film still" },
];
export class LocalStudio {
  private jobs = new Map<string, Job>();
  private tail = Promise.resolve();
  constructor(
    private render: Renderer,
    readonly folder = resolve(".data/renders"),
  ) {
    mkdirSync(folder, { recursive: true });
  }

  image(id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) return;
    const path = resolve(this.folder, id + ".png");
    if (existsSync(path)) return path;
  }

  execute(cmd: Command): Snapshot {
    if (cmd.action === "create") {
      const existing = this.jobs.get(cmd.key);
      if (existing) {
        if (JSON.stringify(existing.brief) !== JSON.stringify(cmd.brief))
          throw Error("This request key is already in use.");
        return existing.state;
      }
      const brief = cmd.brief;
      if (brief.reference || brief.format === "Video")
        throw Error(
          "Local generation supports stills and edits to local takes only.",
        );
      if (brief.artifact && !this.image(brief.artifact))
        throw Error("The selected local take is no longer available.");
      const state: Snapshot = {
        id: cmd.key,
        conversation: brief.conversation ?? randomUUID(),
        phase: "queued",
        status: "queued",
        text: "",
        activity: "Waiting for the GPU",
        pending: [],
        media: [],
      };
      const job = { brief, state, controller: new AbortController() };
      this.jobs.set(state.id, job);
      if (
        !brief.artifact &&
        brief.prompt.split(/\s+/).length < 5 &&
        !/photo|painting|watercolor|illustration|film|sketch|portrait|drawing/i.test(
          brief.prompt,
        )
      ) {
        state.phase = "waiting_for_input";
        state.status = "in_progress";
        state.pending = [
          {
            type: "fal.input_request",
            status: "pending",
            id: "style",
            kind: "clarification",
            prompt: "How should it look?",
            questions: [
              {
                id: "medium",
                text: "Choose a medium or describe your own.",
                multiple: false,
                allow_text: true,
                options: styles,
              },
            ],
          },
        ];
      } else this.enqueue(job, brief.prompt);
      return state;
    }
    const job = this.jobs.get(cmd.id);
    if (!job) throw Error("The local renderer restarted. Start a new request.");
    const { state } = job;
    if (cmd.action === "cancel" && state.phase !== "finished") {
      job.controller.abort();
      Object.assign(state, {
        status: "cancelled",
        phase: "finished",
        pending: [],
      });
    }
    if (cmd.action === "answer") {
      if (cmd.key === job.answerKey) return state;
      if (
        state.phase !== "waiting_for_input" ||
        cmd.input !== "style" ||
        cmd.answer.kind !== "answers"
      )
        throw Error("This question is no longer open.");
      const a = cmd.answer.answers[0];
      const choice = styles.find((s) => s.id === a.selected_option_ids[0]);
      const medium = [choice?.label, a.text].filter(Boolean).join(", ");
      if (a.question_id !== "medium" || !medium)
        throw Error("Choose a style or describe one.");
      job.answerKey = cmd.key;
      this.enqueue(job, medium + " of " + job.brief.prompt);
    }
    return state;
  }

  // Serialize local jobs so two tabs cannot load the same model onto the GPU twice.
  private enqueue(job: Job, request: string) {
    const {
      state,
      brief,
      controller: { signal },
    } = job;
    Object.assign(state, { status: "queued", phase: "queued", pending: [] });
    this.tail = this.tail
      .then(async () => {
        if (signal.aborted) return;
        state.phase = "running";
        state.status = "in_progress";
        state.activity = "Preparing the image brief";
        const output = resolve(this.folder, state.id + ".png");
        const original = brief.artifact
          ? this.image(brief.artifact)
          : undefined;
        const base = original
          ? JSON.parse(readFileSync(original + ".json", "utf8"))
          : undefined;
        // The initial PNG carries composition. Repeating the old text can
        // contradict the new lighting, subject or medium.
        const prompt = request;
        signal.throwIfAborted();
        const ratio =
          brief.ratio === "Auto" ? (base?.ratio ?? "1:1") : brief.ratio;
        await this.render({
          prompt,
          ratio,
          output,
          original,
          signal,
          progress: (label) => {
            state.activity = label;
          },
        });
        signal.throwIfAborted();
        writeFileSync(output + ".json", JSON.stringify({ prompt, ratio }));
        state.media = [
          { id: state.id, url: "/api/local/images/" + state.id, type: "image" },
        ];
        state.text = original
          ? "Here’s the revision. Use Compare to check what changed."
          : "Select Refine to make a variation of this image.";
        state.status = "completed";
        state.phase = "finished";
      })
      .catch(() => {
        if (signal.aborted) return;
        state.status = "failed";
        state.phase = "finished";
        state.error =
          "Local rendering failed. Check the model files and available GPU memory, then try a square image.";
      });
  }
}
