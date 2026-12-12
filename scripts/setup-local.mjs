import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

if (process.platform !== "win32" || process.arch !== "x64")
  throw Error(
    "For other platforms set SD_CLI and SD_MODEL manually. See README.",
  );
const dir = resolve(".data");
await mkdir(dir, { recursive: true });
async function install(name, url, expected) {
  const file = resolve(dir, name);
  const temp = file + ".partial";
  if (!existsSync(file)) {
    console.log("Downloading", name);
    execFileSync(
      "curl.exe",
      [
        "--fail",
        "--location",
        "--proto",
        "=https",
        "--retry",
        "3",
        "--progress-bar",
        "--show-error",
        "--output",
        temp,
        url,
      ],
      { stdio: "inherit" },
    );
  }
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(existsSync(file) ? file : temp))
    hash.update(chunk);
  if (hash.digest("hex") !== expected)
    throw Error("Checksum failed for " + name);
  if (!existsSync(file)) await rename(temp, file);
  console.log("Verified", name);
  return file;
}
const zip = await install(
  "vulkan.zip",
  "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1233-571e42f/sd-master-571e42f-bin-win-vulkan-x64.zip",
  "06e2c51febbd74e67b4749f8104e6d27ad71a740ebf1e0dc95817037dd48953f",
);
await mkdir(resolve(dir, "bin"), { recursive: true });
execFileSync("tar.exe", ["-xf", zip, "-C", resolve(dir, "bin")]);
await install(
  "sd15.safetensors",
  "https://huggingface.co/Comfy-Org/stable-diffusion-v1-5-archive/resolve/9cfd069101959ca3828bf9c04a4419870832b74f/v1-5-pruned-emaonly-fp16.safetensors",
  "e9476a13728cd75d8279f6ec8bad753a66a1957ca375a1464dc63b37db6e3916",
);
console.log("Ready. Run npm run local.");
