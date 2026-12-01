import catalogRows from "../data/exerciseCatalog.json";

// Pictures come from the public-domain Free Exercise DB
// (github.com/yuhonas/free-exercise-db, Unlicense). Each exercise has a start
// and end photo. A trainer's own image_url always wins over the match.
const IMAGE_BASE =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

export type CatalogExercise = {
  name: string;
  id: string;
  imageCount: number;
  muscle: string;
  equipment: string;
  category: string;
};

// [name, id, imageCount, primary muscle, equipment, category]
type CatalogRow = [string, string, number, string, string, string];

export const exerciseCatalog: CatalogExercise[] = (catalogRows as CatalogRow[]).map(
  ([name, id, imageCount, muscle, equipment, category]) => ({
    name,
    id,
    imageCount,
    muscle,
    equipment,
    category,
  })
);

// Gym shorthand → the words the catalog uses.
const ALIASES: [RegExp, string][] = [
  [/\bdb\b/g, "dumbbell"],
  [/\bdbs\b/g, "dumbbell"],
  [/\bbb\b/g, "barbell"],
  [/\bkb\b/g, "kettlebell"],
  [/\bkbs\b/g, "kettlebell"],
  [/\brdls?\b/g, "romanian deadlift"],
  [/\bsldl\b/g, "stiff legged deadlift"],
  [/\bohp\b/g, "overhead press"],
  [/\bbench\b(?! press)/g, "bench press"],
  [/\bpull ups?\b/g, "pullups"],
  [/\bpullup\b/g, "pullups"],
  [/\bchin ups?\b/g, "chin up"],
  [/\bpush ups?\b/g, "pushups"],
  [/\bpushup\b/g, "pushups"],
  [/\bsit ups?\b/g, "sit up"],
  [/\blat pull ?down\b/g, "pulldown"],
  [/\btricep\b/g, "triceps"],
  [/\bbicep\b/g, "biceps"],
  [/\bcurls\b/g, "curl"],
  [/\brows\b/g, "row"],
  [/\bsquats\b/g, "squat"],
  [/\blunges\b/g, "lunge"],
  [/\braises\b/g, "raise"],
  [/\bjumps\b/g, "jump"],
  [/\bswings\b/g, "swing"],
  [/\bcarries\b/g, "carry"],
  [/\bfarmer s\b/g, "farmers"],
  [/\bextensions\b/g, "extension"],
  [/\b(flyes|flys|fly)\b/g, "flye"],
  [/\bglute bridge\b/g, "butt lift bridge"],
  [/\bhip thrusts?\b/g, "barbell hip thrust"],
  [/\bplanks\b/g, "plank"],
];

const STOP_WORDS = new Set(["the", "a", "with", "on", "to", "and", "of", "medium", "grip"]);

export function normalizeExerciseName(name: string) {
  let value = ` ${name.toLowerCase()} `
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ");

  ALIASES.forEach(([pattern, replacement]) => {
    value = value.replace(pattern, replacement);
  });

  return value.replace(/\s+/g, " ").trim();
}

function tokens(name: string) {
  return normalizeExerciseName(name)
    .split(" ")
    .filter((word) => word && !STOP_WORDS.has(word));
}

const indexed = exerciseCatalog.map((exercise) => ({
  exercise,
  normalized: normalizeExerciseName(exercise.name),
  words: new Set(tokens(exercise.name)),
}));

const byNormalized = new Map(indexed.map((row) => [row.normalized, row.exercise]));

// Common coaching names whose closest catalog entry is not the obvious one.
const PHRASES: Record<string, string> = {
  squat: "Barbell Squat",
  "back squat": "Barbell Squat",
  "barbell back squat": "Barbell Squat",
  deadlift: "Barbell Deadlift",
  "bench press": "Barbell Bench Press - Medium Grip",
  "farmer carry": "Farmer's Walk",
  "farmers carry": "Farmer's Walk",
  "farmers walk": "Farmer's Walk",
  "kettlebell swing": "One-Arm Kettlebell Swings",
  "box jump": "Front Box Jump",
  "lateral raise": "Side Lateral Raise",
  "dumbbell lateral raise": "Side Lateral Raise",
  "leg curl": "Lying Leg Curls",
  "hamstring curl": "Lying Leg Curls",
  "calf raise": "Standing Calf Raises",
  "bulgarian split squat": "Split Squat with Dumbbells",
  "dumbbell bulgarian split squat": "Split Squat with Dumbbells",
};

Object.entries(PHRASES).forEach(([phrase, catalogName]) => {
  const target = exerciseCatalog.find((exercise) => exercise.name === catalogName);
  if (target) byNormalized.set(normalizeExerciseName(phrase), target);
});
const matchCache = new Map<string, CatalogExercise | null>();

// Best catalog match for a free-typed exercise name, or null when nothing is
// close enough to be trusted (a wrong picture is worse than no picture).
export function findCatalogExercise(name: string): CatalogExercise | null {
  const key = normalizeExerciseName(name || "");
  if (!key) return null;
  if (matchCache.has(key)) return matchCache.get(key) || null;

  let best: CatalogExercise | null = byNormalized.get(key) || null;

  if (!best) {
    const wanted = tokens(name);
    let bestScore = 0;

    if (wanted.length > 0) {
      indexed.forEach((row) => {
        const shared = wanted.filter((word) => row.words.has(word)).length;
        if (shared === 0) return;

        // Reward covering the typed words; lightly penalise extra catalog words
        // so "Squat" prefers "Barbell Squat" over "Barbell Side Split Squat".
        const coverage = shared / wanted.length;
        const precision = shared / row.words.size;
        const score = coverage * 0.75 + precision * 0.25;

        if (score > bestScore) {
          bestScore = score;
          best = row.exercise;
        }
      });
    }

    if (bestScore < 0.7) best = null;
  }

  matchCache.set(key, best);
  return best;
}

export function catalogImageUrls(exercise: CatalogExercise) {
  return Array.from(
    { length: Math.min(exercise.imageCount, 2) },
    (_, index) => `${IMAGE_BASE}${exercise.id}/${index}.jpg`
  );
}

// Image URLs to show for an exercise: the custom one if set, else the
// matched catalog photos (start + end position), else none.
export function exerciseImageUrls(name: string, customUrl?: string | null) {
  if (customUrl && customUrl.trim()) return [customUrl.trim()];

  const match = findCatalogExercise(name);
  return match ? catalogImageUrls(match) : [];
}

export function searchCatalog(query: string, limit = 30) {
  const wanted = tokens(query);
  if (wanted.length === 0) return exerciseCatalog.slice(0, limit);

  return indexed
    .map((row) => {
      const hits = wanted.filter((word) =>
        [...row.words].some((catalogWord) => catalogWord.startsWith(word))
      ).length;
      return { row, hits };
    })
    .filter((item) => item.hits === wanted.length)
    .sort(
      (a, b) =>
        a.row.words.size - b.row.words.size ||
        a.row.exercise.name.localeCompare(b.row.exercise.name)
    )
    .slice(0, limit)
    .map((item) => item.row.exercise);
}
