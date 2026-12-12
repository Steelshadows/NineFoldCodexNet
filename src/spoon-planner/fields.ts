export const spoonMinimum = -12;
export const spoonMaximum = 12;
export const planNoteLength = 400;

export const moods = [
  { value: "excited", label: "Looking forward to it" },
  { value: "calm", label: "Calm" },
  { value: "neutral", label: "Neutral" },
  { value: "unsure", label: "Unsure" },
  { value: "anxious", label: "Anxious" },
  { value: "overwhelmed", label: "Overwhelmed" },
  { value: "low", label: "Low" },
] as const;

type Mood = (typeof moods)[number]["value"];

export interface SpoonPlan {
  mood: Mood | null;
  spoons: number;
  note: string;
  revision: number;
}

export const emptyPlan: SpoonPlan = { mood: null, spoons: 0, note: "", revision: 0 };

export function parseSpoonPlan(form: FormData): SpoonPlan | null {
  const mood = form.get("mood");
  const label = moods.find(({ value }) => value === mood);
  const number = form.get("spoons");
  const note = form.get("note");
  const version = form.get("revision");
  if ((!label && mood !== "") || typeof number !== "string" || !/^-?\d{1,2}$/.test(number)
    || typeof note !== "string" || typeof version !== "string" || !/^\d+$/.test(version)) return null;
  const spoons = Number(number);
  const revision = Number(version);
  const text = note.trim();
  if (spoons < spoonMinimum || spoons > spoonMaximum || !Number.isSafeInteger(revision)
    || text.length > planNoteLength || text.includes("\0")) return null;
  return { mood: label?.value ?? null, spoons, note: text, revision };
}

export function spoonLabel(spoons: number) {
  const sign = spoons < 0 ? "−" : spoons > 0 ? "+" : "";
  const magnitude = Math.abs(spoons);
  return `${sign}${magnitude} ${magnitude === 1 ? "spoon" : "spoons"}`;
}
