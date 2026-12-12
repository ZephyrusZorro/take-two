import { Composer } from "./Composer.tsx";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Plus,
  History,
  Link2,
  ChevronDown,
  Trash2,
  Check,
  LoaderCircle,
  KeyRound,
  ArrowRight,
  CornerDownRight,
} from "lucide-react";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./styles.css";
import { post, useStudio } from "./useStudio.ts";
import { source, starters, looks, matchSample } from "./samples.ts";
import { Questions } from "./Questions.tsx";
import { Dialog, Result } from "./Media.tsx";
import { active, type Brief, type Media } from "./types.ts";

type Panel = "history" | "connect" | "reference" | "live" | "local";
function App() {
  const studio = useStudio();
  const { chat, turn, locked, live, offline, local } = studio;
  const [panel, show] = useState<Panel>();
  const [draft, type] = useState("");
  const [ratio, crop] = useState("Auto");
  const [format, choose] = useState<Brief["format"]>("Auto");
  const [reference, link] = useState("");
  const [artifact, pick] = useState<Media>();
  const [message, tell] = useState("");
  const [confirm, ask] = useState("");
  const [connecting, wait] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const preview = chat?.preview ?? !live;
  const results = chat?.turns.flatMap((t) => t.result?.media ?? []) ?? [];
  const latest = results.at(-1);
  const selected = artifact ?? (preview ? latest : undefined);
  const waiting = turn?.result?.phase === "waiting_for_input";
  const wrongMode = !!chat && !preview && !!chat.local !== local;
  const disabled = live === undefined || (!preview && !live) || wrongMode;
  useEffect(() => {
    if (chat)
      requestAnimationFrame(() =>
        bottom.current?.scrollIntoView({ block: "end" }),
      );
  }, [chat?.id, chat?.turns.length, turn?.result?.phase, results.length]);
  useEffect(() => {
    type("");
    link("");
    pick(undefined);
    choose("Auto");
    crop("Auto");
    tell("");
  }, [chat?.id]);
  function close() {
    if (preview && !live) {
      choose("Auto");
      crop("Auto");
    }
    show(undefined);
    ask("");
    tell("");
  }
  function open(id = "") {
    close();
    studio.open(id);
    if (!id) {
      type("");
      link("");
      pick(undefined);
      choose("Auto");
      crop("Auto");
      setTimeout(() => input.current?.focus(), 0);
    }
  }
  function fill(value: string) {
    tell("");
    type(value);
    input.current?.focus();
  }
  function send(prompt = draft) {
    if (disabled || locked || !prompt.trim()) return;
    const brief: Brief = {
      prompt: prompt.trim(),
      ratio,
      format,
      reference: reference || undefined,
      artifact: selected?.id,
      conversation: turn?.result?.conversation,
    };
    if (
      preview &&
      (format !== "Auto" || ratio !== "Auto" || !matchSample(brief))
    ) {
      status();
      return;
    }
    studio.send(brief);
    type("");
    link("");
    pick(undefined);
    tell("");
  }
  async function connect(key?: string) {
    wait(true);
    tell("");
    try {
      await post(
        "connect",
        key === undefined ? { recheck: true } : { key: key.trim() },
      );
      studio.setLive(true);
      if (chat?.preview) {
        studio.open("");
        setTimeout(() => fill(draft), 5);
      }
      close();
    } catch (e) {
      tell(e instanceof Error ? e.message : "Could not connect.");
    } finally {
      wait(false);
    }
  }
  function medium(m: Media) {
    pick(m);
    link("");
    input.current?.focus();
    if (preview) tell("Pick a finish below to revise this sample.");
  }
  function status() {
    show(local ? "local" : live ? "live" : "connect");
    tell("");
  }
  return (
    <>
      <header>
        <div className="cluster">
          <button onClick={() => open()} className="brand">
            <img src="/mark.svg" alt="" />
            Take Two
          </button>
          <button
            className={"mode " + (live && !preview ? "online" : "")}
            onClick={status}
          >
            <i />
            {offline
              ? "Offline"
              : live === undefined
                ? "Checking"
                : preview
                  ? "Sample mode"
                  : local
                    ? "Local AI"
                    : "fal Agent"}
            <ChevronDown size={14} />
          </button>
        </div>
        <nav>
          <button
            onClick={() => show("history")}
            className="history"
            aria-label="History"
          >
            <History />
            <span>History</span>
          </button>
          <button className="dark" onClick={() => open()}>
            <Plus />
            New chat
          </button>
        </nav>
      </header>
      {!studio.saved && (
        <p role="alert">
          Browser storage is full or disabled. Chats may be lost on reload.
        </p>
      )}
      {offline && (
        <p role="alert">
          Can’t reach the local server. Restart it and reload this tab.
        </p>
      )}
      <main className={chat ? "thread" : "home"}>
        {!chat ? (
          <div className="intro">
            <h1>
              What will you <em>create?</em>
            </h1>
            <p>
              {local
                ? "Create an image, then refine the take you like."
                : "Describe an image or video, then refine it together."}
            </p>
          </div>
        ) : (
          <div className="transcript">
            {chat.turns.map((t, i) => {
              const r = t.result;
              const last = t === turn;
              const original = results.find((m) => m.id === t.brief.artifact);
              return (
                <article key={t.key}>
                  <div className="user">
                    {t.brief.artifact && (
                      <small>
                        <CornerDownRight />
                        Based on take{" "}
                        {results.findIndex((m) => m.id === t.brief.artifact) +
                          1}
                      </small>
                    )}
                    {t.brief.reference && (
                      <small>
                        <Link2 />
                        {new URL(t.brief.reference).hostname}
                      </small>
                    )}
                    {t.brief.prompt}
                    {(t.brief.format !== "Auto" ||
                      t.brief.ratio !== "Auto") && (
                      <small>
                        {[t.brief.format, t.brief.ratio]
                          .filter((x) => x !== "Auto")
                          .join(" · ")}
                      </small>
                    )}
                  </div>
                  <div className="agent">
                    <div className="byline">
                      <img alt="" src="/mark.svg" />
                      Take Two {preview && <span>Sample</span>}
                    </div>
                    {t.responses.map((answer, k) => (
                      <p key={k} className="answer">
                        You chose {answer}
                      </p>
                    ))}
                    {r?.text && <p>{r.text}</p>}
                    {r?.media.map((m) => (
                      <Result
                        key={m.id}
                        media={m}
                        number={results.indexOf(m) + 1}
                        previous={
                          original ?? chat.turns[i - 1]?.result?.media[0]
                        }
                        edit={() => medium(m)}
                        disabled={locked}
                        preview={preview}
                      />
                    ))}
                    {r?.phase === "finished" &&
                      r.status === "completed" &&
                      !r.media.length &&
                      !r.text &&
                      !r.error && (
                        <p>
                          No media came back. Try adding a subject or an image
                          reference.
                        </p>
                      )}
                    {r?.status === "cancelled" && (
                      <p>Stopped. Any completed work is still here.</p>
                    )}
                    {last &&
                      locked &&
                      !t.error &&
                      !disabled &&
                      (!waiting || t.request) && (
                        <div role="status" className="running">
                          <LoaderCircle />
                          {t.request?.action === "cancel"
                            ? "Stopping…"
                            : t.request?.action === "answer"
                              ? "Sending your answer…"
                              : r?.activity ||
                                (local
                                  ? "Starting local renderer…"
                                  : "Sending to fal…")}
                        </div>
                      )}
                    {last &&
                      !t.request &&
                      !t.error &&
                      waiting &&
                      !disabled &&
                      r?.pending[0] && (
                        <Questions
                          key={r.pending[0].id}
                          input={r.pending[0]}
                          submit={studio.answer}
                        />
                      )}
                    {(t.error || r?.error) && (
                      <section className="warning" role="alert">
                        {t.error || r?.error}
                        {last && t.error && (
                          <div>
                            <button
                              className="chip"
                              onClick={() => studio.reconnect()}
                            >
                              Retry safely
                            </button>
                            {r && (
                              <button
                                className="chip"
                                onClick={() => studio.reconnect(true)}
                              >
                                Check status
                              </button>
                            )}
                          </div>
                        )}
                        {last && (!locked || !r) && (
                          <button
                            className="chip"
                            onClick={() => {
                              if (locked) open();
                              setTimeout(() => fill(t.brief.prompt), 10);
                            }}
                          >
                            Edit prompt{locked ? " in new chat" : ""}
                          </button>
                        )}
                      </section>
                    )}
                  </div>
                </article>
              );
            })}
            <div ref={bottom} />
          </div>
        )}
        <section className="dock">
          {chat && preview && (
            <div className="finishes">
              {Object.keys(looks).map((l) => (
                <button className="chip" key={l} onClick={() => send(l)}>
                  {l}
                </button>
              ))}
            </div>
          )}
          {message && !panel && <small role="status">{message}</small>}
          {wrongMode && live !== undefined && (
            <small>
              Open this chat with the original engine or start a new chat.
            </small>
          )}
          {chat && !preview && !live && live !== undefined && (
            <button className="chip" onClick={status}>
              Reconnect fal to continue
            </button>
          )}
          <Composer
            local={local}
            input={input}
            draft={draft}
            type={type}
            send={send}
            ratio={ratio}
            crop={crop}
            format={format}
            choose={choose}
            artifact={artifact}
            reference={reference}
            take={results.indexOf(artifact!) + 1}
            clear={() => {
              pick(undefined);
              link("");
              tell("");
            }}
            add={() => {
              tell("");
              show(preview ? "connect" : "reference");
            }}
            status={status}
            preview={preview}
            locked={locked}
            waiting={waiting}
            disabled={disabled}
            canStop={!!turn?.result && !turn.request}
            stop={studio.stop}
            chat={!!chat}
          />
          {chat && (
            <div className="hint">
              {preview
                ? "Sample artwork with local color filters."
                : local
                  ? "Generated on this device · Stable Diffusion 1.5"
                  : "A new generation may use fal credits."}{" "}
              {preview && (
                <button onClick={status}>
                  {live ? "Start live chat" : "Connect fal"}
                </button>
              )}
            </div>
          )}
        </section>
        {!chat && (
          <section className="ideas">
            <div className="row">
              <h2>Try a starting point</h2>
              {preview && live !== undefined && (
                <button onClick={status} className="connect">
                  {studio.issue ? "Check fal access" : "Connect fal"}{" "}
                  <ArrowUpRight />
                </button>
              )}
            </div>
            <div className="cards">
              {starters.map((s, i) => (
                <button
                  key={s.title}
                  onClick={() => {
                    if (preview) {
                      choose("Auto");
                      crop("Auto");
                    }
                    fill(s.prompt);
                  }}
                  className="card"
                >
                  <img src={source(i)} alt={s.description} />
                  <span>
                    {s.title}
                    <ArrowUpRight />
                  </span>
                </button>
              ))}
            </div>
            {preview && live !== undefined && (
              <p className="hint">
                Samples use preset artwork. Connect fal or{" "}
                <a
                  href="https://github.com/ZephyrusZorro/take-two#2-local-ai--stills-only-no-account-required"
                  target="_blank"
                  rel="noreferrer"
                >
                  set up local AI
                </a>{" "}
                for new images.
              </p>
            )}
          </section>
        )}
      </main>
      {panel === "history" && (
        <Dialog label="Chat history" close={close}>
          <p>
            Saved in this browser. Removing a chat here leaves{" "}
            {local ? "the image files on disk" : "your fal account unchanged"}.
          </p>
          {!studio.chats.length && (
            <p className="empty">Your first chat will appear here.</p>
          )}
          {studio.chats.map((c) => {
            const last = c.turns.at(-1);
            const media = last?.result?.media[0];
            return (
              <div className="entry" key={c.id}>
                <button onClick={() => open(c.id)}>
                  {media?.type === "image" ? (
                    <img
                      src={media.url}
                      alt=""
                      style={{ filter: media.filter }}
                    />
                  ) : (
                    <History />
                  )}
                  <div>
                    {c.turns[0].brief.prompt}
                    <small>
                      {c.preview
                        ? "Sample"
                        : active(last)
                          ? "Check status"
                          : c.local
                            ? "Local AI"
                            : "fal"}{" "}
                      · {new Date(c.updated).toLocaleDateString()}
                    </small>
                  </div>
                </button>
                {confirm === c.id ? (
                  <button
                    onClick={() => {
                      studio.remove(c.id);
                      ask("");
                    }}
                    className="remove"
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    aria-label="Remove local chat"
                    className="icon"
                    disabled={active(last) && !last?.error}
                    onClick={() => ask(c.id)}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            );
          })}
        </Dialog>
      )}
      {panel === "reference" && (
        <Dialog label="Add an image" close={close}>
          <p>
            Paste a direct, public HTTPS image link. Only use images you have
            permission to share with fal.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              try {
                const url = new URL(
                  String(new FormData(e.currentTarget).get("reference")),
                );
                if (
                  url.protocol !== "https:" ||
                  url.username ||
                  url.password ||
                  !url.hostname.includes(".")
                )
                  throw Error();
                link(url.href);
                pick(undefined);
                close();
                input.current?.focus();
              } catch {
                tell("Use a public https:// link without login details.");
              }
            }}
          >
            <input
              name="reference"
              type="url"
              maxLength={4096}
              defaultValue={reference}
              aria-label="Image URL"
              placeholder="https://example.com/photo.jpg"
              required
            />
            {message && <p role="alert">{message}</p>}
            <button className="dark">
              Add reference
              <Plus />
            </button>
          </form>
        </Dialog>
      )}
      {panel === "local" && (
        <Dialog label="Local AI" close={close}>
          <p>
            Images are generated on this computer with Stable Diffusion 1.5.
            This mode uses no fal credits. It supports text prompts and
            variations of local images.
          </p>
          <p>
            Choose Refine under a take to use its image as a starting point.
            Without a selection, each prompt makes a new image.
          </p>
          <p>
            Images and prompts stay in .data/renders even when you remove a chat
            from this browser.
          </p>
          <button className="dark" onClick={close}>
            Got it
          </button>
        </Dialog>
      )}
      {panel === "connect" && (
        <Dialog label="Connect fal" close={close}>
          {studio.issue && (
            <>
              <p role="alert">{message || studio.issue}</p>
              <div className="row">
                <a
                  href="https://fal.ai/dashboard/usage-billing/credits"
                  target="_blank"
                  rel="noreferrer"
                >
                  View credits <ArrowUpRight />
                </a>
                <button
                  className="chip"
                  disabled={connecting}
                  onClick={() => void connect()}
                >
                  {connecting ? "Checking…" : "Recheck server key"}
                </button>
              </div>
            </>
          )}
          <p>
            For image and video requests through fal, use a key with the AGENT
            preset. For free image generation, see the local setup in the
            README.
          </p>
          <p>
            Prompts and references go to fal. Generations can use paid credits.
            This local server keeps the key in memory until you stop it.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void connect(String(new FormData(e.currentTarget).get("key")));
            }}
          >
            <input
              name="key"
              aria-label="fal API key"
              type="password"
              placeholder="Paste your fal API key"
              required
              autoComplete="off"
            />
            {message && !studio.issue && <p role="alert">{message}</p>}
            <div className="row">
              <a
                href="https://fal.ai/dashboard/keys"
                target="_blank"
                rel="noreferrer"
              >
                Get a key <ArrowUpRight />
              </a>
              <button disabled={connecting} className="dark">
                <KeyRound />
                {connecting ? "Checking…" : "Connect"}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {panel === "live" && (
        <Dialog label="fal Agent" close={close}>
          <p>
            <Check /> A key is configured on this server. Each generation can
            use fal credit. Links may expire, so save the files you need.
          </p>
          <button className="dark" onClick={() => open()}>
            New live chat <ArrowRight />
          </button>
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
