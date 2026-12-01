import type { LoggedSet } from "./sessions";

export type LogExercise = {
  key: string;
  // Program exercise id when this came from a planned workout.
  exerciseId?: string;
  name: string;
  section?: string;
  imageUrl?: string | null;
  target?: {
    sets?: string;
    reps?: string;
    weight?: string;
    rpe?: string;
    rest?: string;
    notes?: string;
  };
  sets: LoggedSet[];
  notes: string;
  restSeconds: number;
};

export const RPE_OPTIONS = ["6", "6.5", "7", "7.5", "8", "8.5", "9", "9.5", "10"];

export const RPE_HINTS: Record<string, string> = {
  "10": "Max effort, nothing left",
  "9.5": "Maybe 1 more rep",
  "9": "1 rep left",
  "8.5": "1-2 reps left",
  "8": "2 reps left",
  "7.5": "2-3 reps left",
  "7": "3 reps left",
  "6.5": "3-4 reps left",
  "6": "4+ reps left, fast",
  "5": "Easy, warm-up effort",
};

export function makeKey() {
  return Math.random().toString(36).slice(2, 10);
}

export function blankSet(previous?: LoggedSet): LoggedSet {
  return { weight: previous?.weight || "", reps: previous?.reps || "", rpe: "", done: false };
}

export function parseRestSeconds(value?: string | null, fallback = 90) {
  const text = String(value || "").toLowerCase();
  const number = Number.parseFloat(text.match(/\d+(?:\.\d+)?/)?.[0] || "");
  if (!number) return fallback;
  return Math.round(/min|m\b/.test(text) ? number * 60 : number);
}

export function targetSummary(target?: LogExercise["target"]) {
  if (!target) return "";
  const main = [target.sets && `${target.sets} sets`, target.reps].filter(Boolean).join(" × ");
  return [
    main,
    target.weight && `@ ${target.weight}`,
    target.rpe && `RPE ${target.rpe}`,
    target.rest && `rest ${target.rest}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
