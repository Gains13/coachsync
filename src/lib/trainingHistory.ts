import { supabase } from "./supabaseClient";
import { normalizeExerciseName } from "./exerciseImages";
import type { LoggedSet } from "./sessions";

// Everything a client has lifted, from every place it can be logged:
//  - program:  workout_submissions (client app, or trainer-completed in session)
//  - session:  client_historical_workouts (in-person session logs / imports)
//  - personal: personal_workout_logs (workouts the client designed themselves)
// Selects use * so this works before and after the programming migration.

export type HistorySource = "program" | "session" | "personal";

export type HistoryEntry = {
  key: string; // normalized exercise name, for grouping
  exerciseName: string;
  date: string; // ISO
  source: HistorySource;
  workoutTitle: string;
  sets: LoggedSet[];
  topWeight: number; // heaviest completed set
  bestE1rm: number; // best estimated 1 rep max (Epley), 0 when not computable
  volume: number; // sum of weight x reps
  totalReps: number;
  rpe: number | null; // highest RPE recorded
  timed: boolean; // reps were seconds/minutes, so weight trends matter less
};

type AnyRow = Record<string, unknown>;

export function parseLoad(value: unknown) {
  const text = String(value ?? "").toLowerCase();
  if (!text || /body\s*weight|^bw$/.test(text.trim())) return 0;
  const match = text.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function isTimedReps(value: unknown) {
  return /\b(sec|secs|second|seconds|s|min|mins|minute|minutes)\b/i.test(String(value ?? ""));
}

export function estimateOneRepMax(weight: number, reps: number) {
  if (weight <= 0 || reps <= 0 || reps > 12) return 0;
  if (reps === 1) return weight;
  return Math.round(weight * (1 + reps / 30));
}

function asSets(value: unknown): LoggedSet[] {
  if (!Array.isArray(value)) return [];
  return value.map((raw) => {
    const set = (raw || {}) as AnyRow;
    return {
      weight: String(set.weight ?? ""),
      reps: String(set.reps ?? ""),
      rpe: String(set.rpe ?? ""),
      done: !!set.done,
    };
  });
}

// Older rows only have "3" sets x "10" reps @ "45 lbs" summaries.
function setsFromSummary(sets: unknown, reps: unknown, weight: unknown): LoggedSet[] {
  const count = Math.min(Math.max(Number.parseInt(String(sets ?? ""), 10) || 1, 1), 20);
  return Array.from({ length: count }, () => ({
    weight: String(weight ?? ""),
    reps: String(reps ?? ""),
    rpe: "",
    done: true,
  }));
}

function buildEntry(
  exerciseName: string,
  date: string,
  source: HistorySource,
  workoutTitle: string,
  sets: LoggedSet[],
  fallbackRpe: unknown
): HistoryEntry | null {
  const name = exerciseName.trim();
  if (!name || !date) return null;

  // Only count sets that were done. Session/personal sets without any ticks
  // were logged after the fact, so treat them all as done.
  const anyTicked = sets.some((set) => set.done);
  const counted = anyTicked ? sets.filter((set) => set.done) : sets;
  if (counted.length === 0) return null;

  let topWeight = 0;
  let bestE1rm = 0;
  let volume = 0;
  let totalReps = 0;
  let rpe: number | null = null;
  let timed = false;

  counted.forEach((set) => {
    const weight = parseLoad(set.weight);
    const repsTimed = isTimedReps(set.reps);
    const reps = repsTimed ? 0 : parseLoad(set.reps);
    timed = timed || repsTimed;

    topWeight = Math.max(topWeight, weight);
    bestE1rm = Math.max(bestE1rm, estimateOneRepMax(weight, reps));
    volume += weight * reps;
    totalReps += reps;

    const setRpe = parseLoad(set.rpe);
    if (setRpe > 0) rpe = Math.max(rpe ?? 0, setRpe);
  });

  const exerciseRpe = parseLoad(fallbackRpe);
  if (rpe === null && exerciseRpe > 0) rpe = exerciseRpe;

  return {
    key: normalizeExerciseName(name),
    exerciseName: name,
    date,
    source,
    workoutTitle,
    sets: counted,
    topWeight,
    bestE1rm,
    volume: Math.round(volume),
    totalReps,
    rpe,
    timed,
  };
}

export async function loadTrainingHistory(clientUserId: string) {
  const [submissions, sessions, personal] = await Promise.all([
    supabase
      .from("workout_submissions")
      .select("id, workout_title, submitted_at, workout_submission_exercises(*)")
      .eq("client_user_id", clientUserId),
    supabase
      .from("client_historical_workouts")
      .select("*, client_historical_workout_exercises(*)")
      .eq("client_user_id", clientUserId),
    supabase
      .from("personal_workout_logs")
      .select("*, personal_workout_exercises(*)")
      .eq("client_user_id", clientUserId),
  ]);

  const entries: HistoryEntry[] = [];
  const errors: string[] = [];

  if (submissions.error) errors.push(submissions.error.message);
  ((submissions.data || []) as AnyRow[]).forEach((submission) => {
    const exercises = (submission.workout_submission_exercises || []) as AnyRow[];
    exercises.forEach((exercise) => {
      const logged = asSets(exercise.logged_sets);
      if (logged.length === 0 && exercise.completed === false) return;

      const entry = buildEntry(
        String(exercise.exercise_name || ""),
        String(submission.submitted_at || ""),
        "program",
        String(submission.workout_title || "Workout"),
        logged.length
          ? logged
          : setsFromSummary(exercise.planned_sets, exercise.planned_reps, exercise.planned_weight),
        exercise.rpe
      );
      if (entry) entries.push(entry);
    });
  });

  if (sessions.error) errors.push(sessions.error.message);
  ((sessions.data || []) as AnyRow[]).forEach((session) => {
    if (session.status === "draft") return;
    const exercises = (session.client_historical_workout_exercises || []) as AnyRow[];
    exercises.forEach((exercise) => {
      const logged = asSets(exercise.logged_sets);
      const entry = buildEntry(
        String(exercise.exercise_name || ""),
        String(session.workout_date || session.created_at || ""),
        "session",
        String(session.title || "Session"),
        logged.length ? logged : setsFromSummary(exercise.sets, exercise.reps, exercise.weight),
        null
      );
      if (entry) entries.push(entry);
    });
  });

  // Personal logs may be unreadable for trainers depending on policies; that
  // is not worth an error banner, so it is only reported for the client.
  if (personal.error) errors.push(personal.error.message);
  ((personal.data || []) as AnyRow[]).forEach((log) => {
    const exercises = (log.personal_workout_exercises || []) as AnyRow[];
    exercises.forEach((exercise) => {
      const logged = asSets(exercise.logged_sets);
      if (logged.length === 0 && !exercise.sets && !exercise.reps && !exercise.weight) return;
      const entry = buildEntry(
        String(exercise.exercise_name || ""),
        String(log.logged_at || log.created_at || ""),
        "personal",
        String(log.title || "Personal workout"),
        logged.length ? logged : setsFromSummary(exercise.sets, exercise.reps, exercise.weight),
        exercise.rpe
      );
      if (entry) entries.push(entry);
    });
  });

  entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  return { entries, errors };
}

export type ExerciseProgress = {
  key: string;
  exerciseName: string;
  entries: HistoryEntry[]; // oldest first
  latest: HistoryEntry;
  bestWeight: number;
  bestE1rm: number;
  // Change in the main metric from the first to the latest entry, as a %.
  changePercent: number | null;
  prRecently: boolean; // a weight or e1RM PR in the last 14 days
};

export function groupByExercise(entries: HistoryEntry[]): ExerciseProgress[] {
  const groups = new Map<string, HistoryEntry[]>();
  entries.forEach((entry) => {
    const list = groups.get(entry.key) || [];
    list.push(entry);
    groups.set(entry.key, list);
  });

  const fortnightAgo = Date.now() - 14 * 86400000;

  return [...groups.entries()]
    .map(([key, list]) => {
      const latest = list[list.length - 1];
      const metric = (entry: HistoryEntry) => entry.bestE1rm || entry.topWeight;
      const first = list.find((entry) => metric(entry) > 0);
      const changePercent =
        first && metric(latest) > 0 && first !== latest
          ? Math.round(((metric(latest) - metric(first)) / metric(first)) * 100)
          : null;

      let runningBest = 0;
      let prRecently = false;
      list.forEach((entry, index) => {
        const value = metric(entry);
        if (index > 0 && value > runningBest && new Date(entry.date).getTime() >= fortnightAgo) {
          prRecently = true;
        }
        runningBest = Math.max(runningBest, value);
      });

      return {
        key,
        exerciseName: latest.exerciseName,
        entries: list,
        latest,
        bestWeight: Math.max(...list.map((entry) => entry.topWeight)),
        bestE1rm: Math.max(...list.map((entry) => entry.bestE1rm)),
        changePercent,
        prRecently,
      };
    })
    .sort((a, b) => new Date(b.latest.date).getTime() - new Date(a.latest.date).getTime());
}

// The sets from the most recent time this exercise was done, for "Previous".
export function previousSetsByExercise(entries: HistoryEntry[]) {
  const map = new Map<string, LoggedSet[]>();
  entries.forEach((entry) => map.set(entry.key, entry.sets)); // oldest → newest
  return map;
}
