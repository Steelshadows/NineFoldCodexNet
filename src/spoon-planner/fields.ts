export const spoonMinimum = -12;
export const spoonMaximum = 12;
export const planNoteLength = 400;

export const moods = [
  { value: "excited", label: "Looking forward to it" },
  { value: "amused", label: "Amused" },
  { value: "calm", label: "Calm" },
  { value: "neutral", label: "Neutral" },
  { value: "unsure", label: "Unsure" },
  { value: "frustrated", label: "Frustrated" },
  { value: "anxious", label: "Anxious" },
  { value: "overwhelmed", label: "Overwhelmed" },
  { value: "low", label: "Low" },
] as const;

export type Mood = (typeof moods)[number]["value"];

export interface SpoonPlan {
  mood: Mood | null;
  spoons: number;
  note: string;
  revision: number;
}

export const emptyPlan: SpoonPlan = { mood: null, spoons: 0, note: "", revision: 0 };

export function parseSpoonValue(value: unknown) {
  if (typeof value !== "string" || !/^-?\d{1,2}$/.test(value)) return null;
  const spoons = Number(value);
  return spoons >= spoonMinimum && spoons <= spoonMaximum ? spoons : null;
}

export function parseSpoonPlan(form: FormData): SpoonPlan | null {
  const mood = form.get("mood");
  const label = moods.find(({ value }) => value === mood);
  const spoons = parseSpoonValue(form.get("spoons"));
  const note = form.get("note");
  const version = form.get("revision");
  if ((!label && mood !== "") || spoons === null
    || typeof note !== "string" || typeof version !== "string" || !/^\d+$/.test(version)) return null;
  const revision = Number(version);
  const text = note.trim();
  if (!Number.isSafeInteger(revision) || text.length > planNoteLength || text.includes("\0")) return null;
  return { mood: label?.value ?? null, spoons, note: text, revision };
}

export function spoonQuantity(spoons: number) {
  return `${spoons} ${Math.abs(spoons) === 1 ? "spoon" : "spoons"}`;
}

export function spoonLabel(spoons: number) {
  const quantity = spoonQuantity(Math.abs(spoons));
  if (spoons > 0) return `${quantity} expended`;
  if (spoons < 0) return `${quantity} recovered`;
  return quantity;
}
