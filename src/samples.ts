import type { Brief, Snapshot } from "./types.ts";

export const starters = [
  {
    title: "Product shot",
    description: "Amber perfume balanced on a cut orange",
    prompt:
      "Shoot a glass perfume bottle balanced on a freshly sliced orange. Hard afternoon sun, beads of water on the glass, and a deep orange backdrop.",
  },
  {
    title: "Film still",
    description: "A lone hiker underneath a towering cloud",
    prompt:
      "Frame a tiny hiker in a red jacket on a rolling green hill. Fill most of the frame with one towering cloud against a blue sky. Give it the grain of 35mm film.",
  },
  {
    title: "Editorial",
    description: "Side profile in a sculpted scarlet collar",
    prompt:
      "Make a tight editorial portrait in profile. Dark sunglasses, a sculptural red collar and a crimson studio wall. Use a single hard light from the side.",
  },
  {
    title: "Character",
    description: "Fuzzy yellow creature against lavender",
    prompt:
      "Design a fuzzy lemon-yellow creature with big googly eyes and tiny orange feet. Photograph it like a handmade stop-motion puppet on a lavender set.",
  },
];
export const source = (i: number) => "/still-" + i + ".webp";
export const looks = {
  "Black and white": "grayscale(1) contrast(1.18)",
  "Warmer light": "sepia(.38) saturate(1.26)",
  "Cool tones": "hue-rotate(-18deg) saturate(.78)",
  "Soft fade": "contrast(.8) saturate(.7) brightness(1.09)",
  Original: "none",
};

// Samples are static, local assets. They never enter the fal request path.
export function sample(
  index: number,
  look: keyof typeof looks = "Original",
): Snapshot {
  return {
    id: crypto.randomUUID(),
    conversation: "sample",
    status: "completed",
    phase: "finished",
    text: "Sample still · " + look,
    activity: "",
    pending: [],
    media: [
      {
        id: crypto.randomUUID() + "-" + index,
        url: source(index),
        type: "image",
        filter: looks[look],
      },
    ],
  };
}
export function matchSample(b: Brief) {
  const index = starters.findIndex((s) => s.prompt === b.prompt);
  if (index !== -1) return sample(index);
  const look = Object.keys(looks).find(
    (l) => l.toLowerCase() === b.prompt.toLowerCase(),
  ) as keyof typeof looks | undefined;
  if (b.artifact && look) return sample(Number(b.artifact.slice(-1)), look);
}
