# Take Two

A creative chat for the moment you want to say “use the first shot, but change the light.” [Read the one-page product note](./Product-note.pdf).

## Version 1 · Built

- **Start with a brief.** Write a prompt, adapt one of four examples, or add a public HTTPS image link. Request an image or video, set a ratio, or let the fal Agent choose.
- **Stay in the conversation.** Follow progress, answer questions, approve or decline a proposed action, stop work, and reopen a chat in this browser.
- **Revise a specific take.** Refine a result by its fal artifact ID. Keep the original and slide between two images to judge the change.
- **Test without credits.** A separate local renderer can generate images from new prompts and make image-to-image variations on a GPU. It doesn't contact fal.

## Version 2 · In priority order

1. **Upload local files.** A shop owner should be able to start from a phone photo without hosting it first.
2. **Save selected originals.** A creator should still have the chosen file after the provider link expires.
3. **Show cost before a run.** An estimate helps someone choose between another still and a more expensive video.

## Local results

| Take 1 · Travel poster | Take 2 · Watercolor at sunset |
| --- | --- |
| ![Red lighthouse with a small boat to its left](./examples/poster.png) | ![Watercolor of the lighthouse at sunset, now without the boat](./examples/watercolor.png) |

The lighthouse stayed in place. The boat disappeared. This is why **Compare** and **Refine** belong together. If the boat matters, go back to take 1 and try another direction without losing either image.

These are unedited 512 × 512 PNGs from the local Stable Diffusion renderer. Take 2 used take 1 as its starting image. The [test script](./scripts/check-local.ts) contains both prompts. Seeds are random.

## Get started

Use Node.js 22.22 or newer and npm. Developed on Node 24. The TypeScript server and React app share one local port.

```sh
git clone https://github.com/ZephyrusZorro/take-two.git
cd take-two
npm ci
```

Choose one of the two servers below. They use separate ports and separate browser histories. A failed hosted request never switches to the local model.

### 1. fal Agent SDK · images and video

Run `npm run dev` for the main app.

Open [127.0.0.1:4317](http://127.0.0.1:4317). For the compiled frontend run `npm run build` followed by `npm start`. Stop the dev server first.

**Try it without a key.** Select Film still, send the prefilled prompt, choose Black and white, then Compare. Drag the divider and reopen the conversation from History. Sample mode only uses four bundled stills and browser color filters. Custom requests open setup. A sample never substitutes for a fal result.

**Generate with fal.** Get a key with the **AGENT** preset and an account with model credit. See the [fal SDK quickstart](https://fal.ai/docs/documentation/agent/sdk/quickstart). A regular API key can return 403. If the dashboard lacks AGENT, the official fal CLI supports `fal auth login` followed by `fal keys create --preset AGENT --desc "Take Two"`. Keep the printed key private.

Set `FAL_KEY` in a local `.env` beside `package.json`, following [the example](./.env.example), and restart. Alternatively, **Connect fal** accepts a key for the lifetime of this local server. It stays out of browser storage. `PORT` is optional and defaults to 4317. Never use a `VITE_` prefix for a secret.

The server checks access with a model-list call. **Generation and edits can incur charges.** An agent can start work without asking for approval. Keep the app on loopback, on a trusted machine. It has one shared server credential and no user accounts. Do not expose this server to the internet.

### 2. Local AI · stills only, no account required

On Windows x64 with a Vulkan GPU, allow about 3 GB of disk space. Run these commands after `npm ci`.

```sh
npm run setup:local
npm run local
```

The setup script downloads a pinned [stable-diffusion.cpp release](https://github.com/leejet/stable-diffusion.cpp/releases/tag/master-1233-571e42f) and the [SD 1.5 FP16 weights](https://huggingface.co/Comfy-Org/stable-diffusion-v1-5-archive). It verifies SHA-256 checksums. See the [model card](https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5) for intended uses and limitations. No model files are in Git.

Open [127.0.0.1:4318](http://127.0.0.1:4318). Enter “A yellow sailboat” and choose a medium. Open **Refine** under the result and describe the new scene. Compare the images. An unselected prompt starts a fresh image. Local edits condition the model on the selected PNG and can change details beyond the requested edit.

The local process reads optional shell variables `SD_CLI`, `SD_MODEL`, `SD_BACKEND` and `LOCAL_PORT`. It skips the fal key and the hosted API. For multiple GPUs, run `.data/bin/sd-cli.exe --list-devices` and set the backend to the desired device before starting, e.g. `$env:SD_BACKEND="vulkan1"` in PowerShell if Vulkan1 is your dedicated card. Other platforms can supply compatible native binaries and weights via the first two variables. Only Windows was tested.

The local server queues one render at a time. Short, underspecified prompts trigger a simple style question. Images and prompt metadata stay under `.data/renders`. Removing browser history leaves those files on disk. Active local jobs are held in memory and cannot resume after a server restart.

## A short walkthrough with fal

1. Choose Image and enter “Make one square studio photograph of a pale blue ceramic cup on yellow paper. Hard sunlight from the left. No lettering.”
2. If the agent requests input, answer in the thread. Open the returned image at full size.
3. Click **Refine** below the image. Ask “Keep the camera and cup still. Change only the paper to coral.” Compare the images. This is a second generation.
4. Start another chat, then reopen the cup from History. If a task is still running, the app retrieves it by ID. Closing a tab does not cancel a job. Use Stop to request cancellation.

## Design decisions

The first priority was the request and result. Then came questions and interrupted requests. The final pass went to selecting a previous image and comparing versions. A model catalog and a hosted multi-user service would both add setup before someone sees their first image.

- [server/agent.ts](./server/agent.ts) validates the brief and calls `createFalClient().agent.responses` from `@fal-ai/client@1.11.0-alpha.4`. It extracts complete snapshots, including the SDK’s derived fields. The server passes image URLs to fal without downloading them. Output type and ratio are instructions, not guarantees.
- [src/useStudio.ts](./src/useStudio.ts) saves the operation body and idempotency key before submission. After acceptance it polls the response ID every 1.5 seconds while the thread is open. The app replaces the snapshot each time. A lost acknowledgement can be retried with the original key. A new edit gets a new key.
- [src/Questions.tsx](./src/Questions.tsx) renders the pending options and sends an answer to the **same** response. [src/Media.tsx](./src/Media.tsx) handles images, video playback and comparison. The app preserves partial media even if a later operation fails.
- History uses local storage. It contains prompts, answers and media URLs. Use one tab at a time. Deleting local history leaves fal resources intact. Links may expire. Save important results through **Open**.

## Verification

Run `npm test` for the offline suite and `npm run build` for strict TypeScript checks and the production build. Tests use the installed SDK with a controlled HTTP transport. They cover lost acknowledgements, questions, approvals, cancellation, reference inputs, partial results, permission errors, sample isolation and the loopback API.

**Local generation verified.** After local setup, `npm run test:local` exercises the HTTP API, fetches two distinct PNGs and checks that both belong to the same conversation. I ran it on Windows with a GeForce RTX 4060 Laptop GPU. In Chrome I also tested the sailboat prompt, chose Watercolor, made a sunset revision and reopened both images after a reload.

**Hosted generation remains unverified.** The fal Agent endpoint returned “Account is locked” with an AGENT key and a zero balance. No hosted model job ran. I used controlled SDK responses to test the browser flow through clarification, reload, image display and selecting a result for revision.

If fal reports a locked account, check the [fal credits page](https://fal.ai/dashboard/usage-billing/credits) and account status. Once access is restored, select **Check fal access → Recheck server key**. This reads the model list without submitting a generation. A 403 about permissions instead calls for checking the key preset.

The four prompt illustrations were created with OpenAI image generation. [Artwork notes](./ARTWORK.md) include the original prompt. AI coding assistance was used for implementation and tests.
