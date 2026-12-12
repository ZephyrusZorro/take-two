import type {
  AgentAnswer,
  AgentInputRequest,
  AgentResponse,
  AgentStatus,
} from "@fal-ai/client";

export type Media = {
  id: string;
  url: string;
  type: "image" | "video";
  filter?: string;
};
export type Brief = {
  prompt: string;
  conversation?: string;
  reference?: string;
  artifact?: string;
  ratio: string;
  format: "Image" | "Video" | "Auto";
};
export type Command =
  | { action: "create"; key: string; brief: Brief }
  | {
      action: "answer";
      key: string;
      id: string;
      input: string;
      answer: AgentAnswer;
    }
  | { action: "read" | "cancel"; id: string };
export type Snapshot = {
  id: string;
  conversation: string;
  phase: AgentResponse["fal"]["phase"];
  status: AgentStatus;
  text: string;
  activity: string;
  media: Media[];
  pending: AgentInputRequest[];
  error?: string;
  retryAnswer?: boolean;
};
export type Turn = {
  key: string;
  brief: Brief;
  result?: Snapshot;
  request?: Command;
  error?: string;
  responses: string[];
  answering?: string;
};
export type Chat = {
  id: string;
  local?: boolean;
  preview: boolean;
  turns: Turn[];
  updated: number;
};
export function active(turn?: Turn) {
  return (
    !!turn &&
    (!!turn.request || !turn.result || turn.result.phase !== "finished")
  );
}
