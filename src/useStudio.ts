import { useEffect, useRef, useState } from "react";
import type { AgentAnswer, AgentInputRequest } from "@fal-ai/client";
import {
  active,
  type Brief,
  type Chat,
  type Command,
  type Snapshot,
  type Turn,
} from "./types.ts";
import { matchSample } from "./samples.ts";

const storage = "taketwo.v1";
function restore(): Chat[] {
  try {
    return JSON.parse(localStorage.getItem(storage) || "[]");
  } catch {
    return [];
  }
}
export async function post(path: string, body: unknown) {
  const res = await fetch("/api/" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(32000),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not reach the studio.");
  return data;
}

export function useStudio() {
  const [chats, setChats] = useState<Chat[]>(restore);
  const [selected, select] = useState(() => location.hash.slice(1));
  const [saved, setSaved] = useState(true);
  const [live, setLive] = useState<boolean>();
  const [local, setLocal] = useState(false);
  const [offline, setOffline] = useState(false);
  const [issue, setIssue] = useState<string>();
  const chat = chats.find((c) => c.id === selected);
  const turn = chat?.turns.at(-1);
  const locked = active(turn);
  const busy = useRef(new Map<string, Command>());
  useEffect(() => {
    const route = () => select(location.hash.slice(1));
    window.addEventListener("hashchange", route);
    fetch("/api/status")
      .then((r) => r.json())
      .then((r) => {
        setLive(r.live);
        setLocal(!!r.local);
        setIssue(r.issue);
      })
      .catch(() => setOffline(true));
    return () => window.removeEventListener("hashchange", route);
  }, []);
  function open(id = "") {
    location.hash = id;
    select(id);
  }
  useEffect(() => {
    try {
      localStorage.setItem(storage, JSON.stringify(chats));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [chats]);
  function patch(key: string, change: Partial<Turn>) {
    setChats((cs) =>
      cs.map((c) =>
        c.turns.at(-1)?.key === key
          ? {
              ...c,
              turns: [
                ...c.turns.slice(0, -1),
                { ...c.turns.at(-1)!, ...change },
              ],
            }
          : c,
      ),
    );
  }

  async function dispatch(t: Turn, cmd: Command) {
    if (busy.current.has(t.key) && cmd.action !== "cancel") return;
    busy.current.set(t.key, cmd);
    try {
      const result: Snapshot = await post(local ? "local/turn" : "turn", cmd);
      if (busy.current.get(t.key) !== cmd) return;
      const retry = result.retryAnswer && cmd.action === "answer";
      patch(t.key, {
        result,
        request: retry ? cmd : undefined,
        error: retry ? result.error : undefined,
        responses:
          !retry && cmd.action === "answer" && t.answering
            ? [...t.responses, t.answering]
            : t.responses,
        answering: retry ? t.answering : undefined,
      });
    } catch (e) {
      if (busy.current.get(t.key) !== cmd) return;
      patch(t.key, {
        error:
          e instanceof Error && e.name === "Error"
            ? e.message
            : "Connection interrupted. Retry to check the same request.",
      });
    } finally {
      if (busy.current.get(t.key) === cmd) busy.current.delete(t.key);
    }
  }
  // Only observe the open thread. Returning to it retrieves the same response.
  useEffect(() => {
    if (
      !live ||
      !locked ||
      !turn ||
      turn.error ||
      chat?.preview ||
      !!chat?.local !== local
    )
      return;
    if (turn.request) {
      void dispatch(turn, turn.request);
      return;
    }
    const result = turn.result;
    if (!result || result.phase === "waiting_for_input") return;
    const timer = setTimeout(
      () => void dispatch(turn, { action: "read", id: result.id }),
      1500,
    );
    return () => clearTimeout(timer);
  }, [turn, live, locked, chat?.preview, chat?.local, local]);

  function send(brief: Brief) {
    if (locked || live === undefined) return;
    const preview = chat?.preview ?? !live;
    const key = crypto.randomUUID();
    const id = chat?.id || crypto.randomUUID();
    const t: Turn = { key, brief, responses: [] };
    if (preview) {
      t.result = matchSample(brief);
      if (!t.result) return;
    } else t.request = { action: "create", key, brief };
    const next: Chat = {
      id,
      local,
      preview,
      updated: Date.now(),
      turns: [...(chat?.turns ?? []), t],
    };
    setChats((cs) => [next, ...cs.filter((c) => c.id !== id)]);
    open(id);
  }
  function answer(
    input: AgentInputRequest,
    answer: AgentAnswer,
    label: string,
  ) {
    if (!turn?.result) return;
    patch(turn.key, {
      request: {
        action: "answer",
        key: crypto.randomUUID(),
        id: turn.result.id,
        input: input.id,
        answer,
      },
      answering: label,
      error: undefined,
    });
  }
  function stop() {
    if (!turn?.result) return;
    const id = turn.result.id;
    // A read in flight is harmless. Ignore its result if the user cancels.
    patch(turn.key, { request: { action: "cancel", id }, error: undefined });
  }
  function reconnect(checkOnly = false) {
    if (!turn) return;
    patch(turn.key, {
      error: undefined,
      request:
        checkOnly && turn.result
          ? { action: "read", id: turn.result.id }
          : turn.request,
    });
  }
  return {
    chat,
    turn,
    chats,
    live,
    setLive,
    offline,
    local,
    issue,
    open,
    send,
    locked,
    answer,
    stop,
    reconnect,
    saved,
    remove: (id: string) => {
      setChats((cs) => cs.filter((c) => c.id !== id));
      if (id === selected) open();
    },
  };
}
