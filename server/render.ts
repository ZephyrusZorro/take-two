import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { randomInt } from "node:crypto";

const dimensions: Record<string, [number, number]> = {
  "1:1": [512, 512],
  "4:5": [512, 640],
  "3:2": [672, 448],
  "16:9": [768, 432],
  "9:16": [432, 768],
};
export interface Drawing {
  prompt: string;
  ratio: string;
  output: string;
  original?: string;
  signal: AbortSignal;
  progress: (label: string) => void;
}
export type Renderer = (drawing: Drawing) => Promise<void>;

// Keep the local process independent of the credential-bearing fal client.
export function diffusion(): Renderer {
  const cli = resolve(process.env.SD_CLI || ".data/bin/sd-cli.exe");
  const model = resolve(process.env.SD_MODEL || ".data/sd15.safetensors");
  if (!existsSync(cli) || !existsSync(model))
    throw Error(
      "Local model unavailable. Run npm run setup:local or set SD_CLI and SD_MODEL.",
    );
  const backend = process.env.SD_BACKEND;
  return async ({ prompt, ratio, output, original, signal, progress }) => {
    const [width, height] = dimensions[ratio] ?? dimensions["1:1"];
    // Prompts are passed as a single argument, with CLI-specific directives removed.
    const clean = prompt
      .replace(/[<>\x00-\x1f]/g, " ")
      .replace(/^-+/, "")
      .trim()
      .slice(0, 850);
    if (!clean) throw Error("Empty visual description");
    const args = [
      "-m",
      model,
      "-o",
      output,
      "-W",
      String(width),
      "-H",
      String(height),
      "--steps",
      "24",
      "--sampling-method",
      "dpm++2m",
      "--cfg-scale",
      "7",
      "-s",
      String(randomInt(1, 2147483647)),
      "--disable-image-metadata",
      "-p",
      clean,
      "-n",
      "text, watermark, logo, signature, deformed, blurry, low quality, cropped, duplicate",
    ];
    if (backend) args.push("--backend", backend);
    if (original) args.push("-i", original, "--strength", "0.78");
    progress("Loading Stable Diffusion");
    await new Promise<void>((success, failure) => {
      const { FAL_KEY, FAL_KEY_ID, FAL_KEY_SECRET, ...env } = process.env;
      const child = spawn(cli, args, {
        shell: false,
        windowsHide: true,
        signal,
        env,
        timeout: 300000,
      });
      const watch = (data: Buffer) => {
        const match = data.toString().match(/(\d+)\s*\/\s*(\d+)\s*-/);
        if (match && Number(match[2]) > 1 && Number(match[2]) <= 24)
          progress("Drawing · step " + match[1] + " of " + match[2]);
      };
      child.stdout.on("data", watch);
      child.stderr.on("data", watch);
      child.on("error", failure);
      child.on("close", (code) =>
        code === 0 && existsSync(output)
          ? success()
          : failure(Error("Renderer exited " + code)),
      );
    });
  };
}
