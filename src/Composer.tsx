import type { RefObject } from "react";
import {
  ArrowUp,
  Link2,
  X,
  ChevronDown,
  Image as Picture,
  Clapperboard,
  Ratio,
  Shapes,
  Square,
} from "lucide-react";
import type { Brief, Media } from "./types.ts";

interface Props {
  input: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  type: (text: string) => void;
  send: () => void;
  ratio: string;
  crop: (ratio: string) => void;
  format: Brief["format"];
  choose: (format: Brief["format"]) => void;
  artifact?: Media;
  reference: string;
  take: number;
  clear: () => void;
  add: () => void;
  status: () => void;
  preview: boolean;
  local: boolean;
  locked: boolean;
  waiting: boolean;
  disabled: boolean;
  canStop: boolean;
  stop: () => void;
  chat: boolean;
}
export function Composer({
  input,
  draft,
  type,
  send,
  ratio,
  crop,
  format,
  choose,
  artifact,
  reference,
  take,
  clear,
  add,
  status,
  preview,
  local,
  locked,
  waiting,
  disabled,
  canStop,
  stop,
  chat,
}: Props) {
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {(artifact || reference) && (
        <div className="attachment">
          {artifact?.type === "image" && (
            <img
              src={artifact.url}
              style={{ filter: artifact.filter }}
              alt=""
            />
          )}
          {reference ? new URL(reference).hostname : "Refine take " + take}
          <button type="button" aria-label="Remove reference" onClick={clear}>
            <X />
          </button>
        </div>
      )}
      <textarea
        ref={input}
        aria-label="Creative brief"
        placeholder={
          locked
            ? waiting
              ? "Answer above to continue…"
              : "Your request is in progress…"
            : local && artifact
              ? "Describe the whole revised scene, including what to keep…"
              : local && chat
                ? "Describe a new image or select Refine above…"
                : chat
                  ? preview
                    ? "Choose a finish or connect fal for custom edits…"
                    : "What would you change?"
                  : local
                    ? "Describe an image to generate on this device…"
                    : "Describe what you have in mind…"
        }
        value={draft}
        maxLength={5000}
        disabled={locked}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        onChange={(e) => type(e.target.value)}
      />
      <div className="row">
        <div className="controls">
          {local ? (
            <span className="local-image">
              <Picture />
              Image
            </span>
          ) : (
            <>
              <button
                type="button"
                className="ref"
                disabled={locked}
                onClick={add}
                title="Add image URL"
                aria-label="Add image URL"
              >
                <Link2 />
                <span>Reference</span>
              </button>
              <label>
                {format === "Video" ? (
                  <Clapperboard />
                ) : format === "Image" ? (
                  <Picture />
                ) : (
                  <Shapes />
                )}
                {format}
                <ChevronDown />
                <select
                  disabled={locked}
                  aria-label="Output type"
                  value={format}
                  onChange={(e) => {
                    choose(e.target.value as Brief["format"]);
                    if (preview && e.target.value !== "Auto") status();
                  }}
                >
                  {["Auto", "Image", "Video"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            <Ratio />
            {ratio === "Auto" ? "Ratio" : ratio}
            <ChevronDown />
            <select
              disabled={locked}
              aria-label="Aspect ratio"
              value={ratio}
              onChange={(e) => {
                crop(e.target.value);
                if (preview && e.target.value !== "Auto") status();
              }}
            >
              {["Auto", "1:1", "4:5", "16:9", "9:16", "3:2"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        {locked ? (
          <button
            className="send stop"
            type="button"
            disabled={!canStop || disabled}
            onClick={stop}
            aria-label="Stop task"
          >
            <Square fill="currentColor" size={16} />
          </button>
        ) : (
          <button
            className="send"
            type="submit"
            disabled={!draft.trim() || disabled}
            aria-label="Send prompt"
          >
            <ArrowUp size={22} />
          </button>
        )}
      </div>
    </form>
  );
}
