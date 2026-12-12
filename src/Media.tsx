import { useState, type ReactNode, useRef, useEffect } from "react";
import {
  X,
  ArrowUpRight,
  Maximize2,
  ArrowLeftRight,
  Download,
  ScanLine,
} from "lucide-react";
import type { Media } from "./types.ts";

export function Dialog({
  children,
  close,
  label,
  wide = false,
}: {
  children: ReactNode;
  close: () => void;
  label: string;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={wide ? "wide" : ""}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="inside">
        <div className="row">
          <h2>{label}</h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function saveSample(media: Media) {
  const image = new Image();
  image.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d")!;
    ctx.filter = media.filter || "none";
    ctx.drawImage(image, 0, 0);
    const a = document.createElement("a");
    a.href = canvas.toDataURL();
    a.download = "take-two-sample.png";
    a.click();
  };
  image.src = media.url;
}

export function Result({
  media,
  previous,
  edit,
  disabled,
  number,
  preview,
}: {
  media: Media;
  previous?: Media;
  edit: () => void;
  disabled: boolean;
  number: number;
  preview: boolean;
}) {
  const [view, set] = useState<"single" | "compare">();
  const [failed, fail] = useState(false);
  const [split, move] = useState(50);
  const isImage = media.type === "image";
  const content = isImage ? (
    <img
      src={media.url}
      alt={"Take " + number}
      onError={() => fail(true)}
      style={{ filter: media.filter }}
    />
  ) : (
    <video
      controls
      playsInline
      preload="metadata"
      src={media.url}
      onError={() => fail(true)}
    />
  );
  return (
    <div className="result">
      {failed ? (
        <p>
          {media.url.startsWith("/api/local/images/")
            ? "This image is missing from the local render folder."
            : "This media link may have expired. You can still use the original as a reference while fal retains it."}
        </p>
      ) : isImage ? (
        <button
          className="still"
          aria-label={"Enlarge take " + number}
          onClick={() => set("single")}
        >
          {content}
          <span>
            <Maximize2 size={16} />
          </span>
        </button>
      ) : (
        content
      )}
      <div className="tools">
        <strong>Take {String(number).padStart(2, "0")}</strong>
        <button onClick={edit} disabled={disabled}>
          <ScanLine />
          Refine
        </button>
        {previous?.type === "image" && isImage && !failed && (
          <button onClick={() => set("compare")}>
            <ArrowLeftRight />
            Compare
          </button>
        )}
        {preview ? (
          <button
            aria-label="Download sample"
            onClick={() => saveSample(media)}
          >
            <Download />
          </button>
        ) : media.url.startsWith("/api/local/images/") ? (
          <a href={media.url} download={"take-" + number + ".png"}>
            Save <Download />
          </a>
        ) : (
          <a href={media.url} target="_blank" rel="noreferrer">
            Open
            <ArrowUpRight />
          </a>
        )}
      </div>
      {view && (
        <Dialog
          close={() => set(undefined)}
          wide
          label={view === "single" ? "Take " + number : "Original & revision"}
        >
          {view === "single" ? (
            <div className="full">{content}</div>
          ) : (
            <>
              <div className="compare">
                {content}
                <img
                  src={previous!.url}
                  alt="Original"
                  style={{
                    filter: previous!.filter,
                    clipPath: "inset(0 " + (100 - split) + "% 0 0)",
                  }}
                />
                <div style={{ left: split + "%" }}>
                  <ArrowLeftRight />
                </div>
                <input
                  type="range"
                  aria-label="Reveal original"
                  value={split}
                  onChange={(e) => move(Number(e.target.value))}
                />
              </div>
              <div className="row caption">
                <span>Original</span>
                <span>Revision</span>
              </div>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}
