import { useState } from "react";
import type { AgentAnswer, AgentInputRequest } from "@fal-ai/client";

type Props = {
  input: AgentInputRequest;
  submit: (input: AgentInputRequest, a: AgentAnswer, label: string) => void;
};
export function Questions({ input, submit }: Props) {
  const [selected, set] = useState<Record<string, string[]>>({});
  const [other, type] = useState<Record<string, string>>({});
  if (input.kind === "approval")
    return (
      <section className="questions">
        <h3>{input.prompt}</h3>
        <p>Approving a generation may use fal credit.</p>
        {input.accepted_answers.map((decision) => (
          <button
            key={decision}
            className={decision === "approve" ? "dark" : "chip"}
            onClick={() =>
              submit(
                input,
                { kind: "approval", decision },
                decision === "approve" ? "Approved" : "Declined",
              )
            }
          >
            {decision === "approve" ? "Approve" : "Decline"}
          </button>
        ))}
      </section>
    );
  const answers = input.questions.map((q) => ({
    question_id: q.id,
    selected_option_ids: selected[q.id] ?? [],
    text: other[q.id]?.trim() || undefined,
  }));
  const labels = input.questions.map((q) =>
    [
      ...q.options
        .filter((o) => selected[q.id]?.includes(o.id))
        .map((o) => o.label),
      other[q.id]?.trim(),
    ]
      .filter(Boolean)
      .join(", "),
  );
  return (
    <form
      className="questions"
      onSubmit={(e) => {
        e.preventDefault();
        submit(input, { kind: "answers", answers }, labels.join(" · "));
      }}
    >
      <h3>{input.prompt}</h3>
      {input.questions.map((q) => (
        <fieldset key={q.id}>
          <legend>
            {q.text} {q.multiple && <small>Choose any</small>}
          </legend>
          {q.options.map((o) => {
            const values = selected[q.id] || [];
            const pressed = values.includes(o.id);
            return (
              <button
                className="chip"
                type="button"
                key={o.id}
                aria-pressed={pressed}
                onClick={() => {
                  const options = pressed
                    ? values.filter((v) => v !== o.id)
                    : q.multiple
                      ? [...values, o.id]
                      : [o.id];
                  set({ ...selected, [q.id]: options });
                }}
              >
                {o.label}
                {o.description && <small>{o.description}</small>}
              </button>
            );
          })}
          {q.allow_text && (
            <input
              aria-label={q.text}
              maxLength={2000}
              placeholder="Write your answer"
              value={other[q.id] ?? ""}
              onChange={(e) => type({ ...other, [q.id]: e.target.value })}
            />
          )}
        </fieldset>
      ))}
      <button
        className="dark"
        disabled={answers.some((a) => !a.selected_option_ids.length && !a.text)}
      >
        Continue
      </button>
    </form>
  );
}
