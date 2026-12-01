import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Copy,
  Dumbbell,
  Pencil,
  Play,
  Plus,
  Save,
  Trash2,
  Trophy,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import type { LoggedSet } from "../lib/sessions";
import {
  estimateOneRepMax,
  groupByExercise,
  loadTrainingHistory,
  parseLoad,
  previousSetsByExercise,
  type HistoryEntry,
} from "../lib/trainingHistory";
import { normalizeExerciseName } from "../lib/exerciseImages";
import SetLogger, { RestTimer } from "./SetLogger";
import { blankSet, makeKey, type LogExercise } from "../lib/setLogging";
import ExercisePicker from "./ExercisePicker";
import ExerciseImage from "./ExerciseImage";
import { btnGhost, btnPrimary, card } from "./ui/styles";

type RoutineExercise = {
  name: string;
  sets: number;
  reps: string;
  weight: string;
  restSeconds: number;
};

type Routine = {
  id: string;
  title: string;
  exercises: RoutineExercise[];
  updated_at: string;
};

type Phase = "home" | "active" | "design" | "done";

type ActiveWorkout = {
  title: string;
  startedAt: number;
  exercises: LogExercise[];
  routineId?: string;
};

type Summary = {
  title: string;
  minutes: number;
  sets: number;
  volume: number;
  prs: string[];
  exercises: LogExercise[];
};

const DRAFT_KEY = "coachsync-personal-workout";

function readDraft(userId: string): ActiveWorkout | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_KEY}-${userId}`);
    return raw ? (JSON.parse(raw) as ActiveWorkout) : null;
  } catch {
    return null;
  }
}

function writeDraft(userId: string, workout: ActiveWorkout | null) {
  try {
    if (workout) localStorage.setItem(`${DRAFT_KEY}-${userId}`, JSON.stringify(workout));
    else localStorage.removeItem(`${DRAFT_KEY}-${userId}`);
  } catch {
    // Storage can be unavailable (private mode); the workout still works.
  }
}

function newLogExercise(name: string, previous?: LoggedSet[], count = 3): LogExercise {
  const base = previous && previous.length ? previous : undefined;
  return {
    key: makeKey(),
    name,
    sets: Array.from({ length: base ? base.length : count }, (_, index) => blankSet(base?.[index])),
    notes: "",
    restSeconds: 90,
  };
}

function routineToExercises(routine: Routine): LogExercise[] {
  return routine.exercises.map((exercise) => ({
    key: makeKey(),
    name: exercise.name,
    target: { sets: String(exercise.sets), reps: exercise.reps, weight: exercise.weight },
    sets: Array.from({ length: Math.max(1, exercise.sets) }, () => ({
      weight: exercise.weight,
      reps: exercise.reps,
      rpe: "",
      done: false,
    })),
    notes: "",
    restSeconds: exercise.restSeconds || 90,
  }));
}

function exercisesToRoutine(exercises: LogExercise[]): RoutineExercise[] {
  return exercises
    .filter((exercise) => exercise.name.trim())
    .map((exercise) => ({
      name: exercise.name.trim(),
      sets: exercise.sets.length,
      reps: exercise.sets.find((set) => set.reps)?.reps || "",
      weight: exercise.sets.find((set) => set.weight)?.weight || "",
      restSeconds: exercise.restSeconds,
    }));
}

function formatElapsed(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

// Drops the columns added by the programming migration, for older databases.
function withoutSetColumns<T extends { logged_sets?: unknown; rpe?: unknown }>(row: T) {
  const copy: Partial<T> = { ...row };
  delete copy.logged_sets;
  delete copy.rpe;
  return copy;
}

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

export default function PersonalWorkoutLogger({ clientUserId }: { clientUserId: string }) {
  const [workout, setWorkout] = useState<ActiveWorkout | null>(() => {
    const draft = readDraft(clientUserId);
    return draft && draft.exercises.length > 0 ? draft : null;
  });
  const [phase, setPhase] = useState<Phase>(() => (workout ? "active" : "home"));
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [routinesAvailable, setRoutinesAvailable] = useState(true);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [rest, setRest] = useState<{ seconds: number; id: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [summary, setSummary] = useState<Summary | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadRoutines = useCallback(async () => {
    const { data, error: routinesError } = await supabase
      .from("client_workout_templates")
      .select("id, title, exercises, updated_at")
      .eq("client_user_id", clientUserId)
      .order("updated_at", { ascending: false });

    if (routinesError) {
      console.error(routinesError);
      setRoutinesAvailable(false);
      return;
    }
    setRoutinesAvailable(true);
    setRoutines((data || []) as Routine[]);
  }, [clientUserId]);

  useEffect(() => {
    if (!clientUserId) return;
    // State is only set after the fetch resolves, not synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadRoutines();
    loadTrainingHistory(clientUserId).then(({ entries }) => setHistory(entries));
  }, [clientUserId, loadRoutines]);

  useEffect(() => {
    if (phase === "active" && workout) writeDraft(clientUserId, workout);
  }, [phase, workout, clientUserId]);

  useEffect(() => {
    if (phase !== "active") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const previous = useMemo(() => previousSetsByExercise(history), [history]);
  const recentNames = useMemo(
    () => unique([...history].reverse().map((entry) => entry.exerciseName)),
    [history]
  );

  // Recent personal workouts, newest first, to repeat in one tap.
  const recentWorkouts = useMemo(() => {
    const byWorkout = new Map<string, { title: string; date: string; names: string[] }>();
    history
      .filter((entry) => entry.source === "personal")
      .forEach((entry) => {
        const id = `${entry.date}|${entry.workoutTitle}`;
        const item = byWorkout.get(id) || { title: entry.workoutTitle, date: entry.date, names: [] };
        item.names.push(entry.exerciseName);
        byWorkout.set(id, item);
      });
    return [...byWorkout.values()]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 4);
  }, [history]);

  function start(title: string, exercises: LogExercise[], routineId?: string) {
    setMessage("");
    setError("");
    setSummary(null);
    setWorkout({ title, startedAt: Date.now(), exercises, routineId });
    setPhase("active");
  }

  function design(routine?: Routine) {
    setMessage("");
    setError("");
    setWorkout({
      title: routine?.title || "",
      startedAt: Date.now(),
      exercises: routine ? routineToExercises(routine) : [],
      routineId: routine?.id,
    });
    setPhase("design");
  }

  function addExercises(names: string[]) {
    setPickerOpen(false);
    setWorkout((current) =>
      current
        ? {
            ...current,
            exercises: [
              ...current.exercises,
              ...names.map((name) => newLogExercise(name, previous.get(normalizeExerciseName(name)))),
            ],
          }
        : current
    );
  }

  function discard() {
    if (!window.confirm("Discard this workout? Nothing will be saved.")) return;
    writeDraft(clientUserId, null);
    setWorkout(null);
    setRest(null);
    setPhase("home");
  }

  async function saveRoutine(asNew = false) {
    if (!workout) return;
    const exercises = exercisesToRoutine(workout.exercises);
    if (exercises.length === 0) {
      setError("Add at least one exercise to save a routine.");
      return;
    }

    let title = workout.title.trim();
    if (!title || asNew) {
      const answer = window.prompt("Routine name", title || "My routine");
      if (!answer?.trim()) return;
      title = answer.trim();
    }

    setError("");
    const payload = {
      client_user_id: clientUserId,
      title,
      exercises,
      updated_at: new Date().toISOString(),
    };

    const result =
      workout.routineId && !asNew
        ? await supabase.from("client_workout_templates").update(payload).eq("id", workout.routineId).select("id").single()
        : await supabase.from("client_workout_templates").insert(payload).select("id").single();

    if (result.error) {
      setError("Could not save routine: " + result.error.message);
      return;
    }

    setWorkout((current) => (current ? { ...current, title, routineId: result.data.id } : current));
    setMessage(`Routine "${title}" saved.`);
    loadRoutines();
  }

  async function deleteRoutine(routine: Routine) {
    if (!window.confirm(`Delete routine "${routine.title}"?`)) return;
    const { error: deleteError } = await supabase.from("client_workout_templates").delete().eq("id", routine.id);
    if (deleteError) setError(deleteError.message);
    else loadRoutines();
  }

  async function finish() {
    if (!workout) return;
    const doneSets = workout.exercises.flatMap((exercise) => exercise.sets.filter((set) => set.done));

    if (doneSets.length === 0) {
      setError("Tick at least one set before finishing (tap ✓ on each set you did).");
      return;
    }

    setIsSaving(true);
    setError("");

    const minutes = Math.max(1, Math.round((Date.now() - workout.startedAt) / 60000));
    const rpes = doneSets.map((set) => parseLoad(set.rpe)).filter((value) => value > 0);
    const avgRpe = rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 2) / 2 : 0;
    const title = workout.title.trim() || "Strength workout";

    const { data: log, error: logError } = await supabase
      .from("personal_workout_logs")
      .insert({
        client_user_id: clientUserId,
        activity_type: "Strength Workout",
        title,
        duration_minutes: minutes,
        location: "",
        intensity: avgRpe ? `RPE ${avgRpe}` : "",
        notes: "",
      })
      .select("id")
      .single();

    if (logError || !log) {
      setError(logError?.message || "Could not save workout.");
      setIsSaving(false);
      return;
    }

    const rows = workout.exercises
      .filter((exercise) => exercise.name.trim() && exercise.sets.some((set) => set.done))
      .map((exercise, index) => {
        const done = exercise.sets.filter((set) => set.done);
        const rpe = Math.max(0, ...done.map((set) => parseLoad(set.rpe)));
        return {
          log_id: log.id,
          exercise_name: exercise.name.trim(),
          sets: String(done.length),
          reps: unique(done.map((set) => set.reps.trim())).join(" / "),
          weight: unique(done.map((set) => set.weight.trim())).join(" / "),
          distance: "",
          duration: "",
          notes: exercise.notes.trim(),
          exercise_order: index + 1,
          logged_sets: done,
          rpe: rpe ? String(rpe) : "",
        };
      });

    let { error: rowsError } = await supabase.from("personal_workout_exercises").insert(rows);

    // Before the programming migration runs, the set-by-set columns don't exist.
    if (rowsError && /logged_sets|rpe/.test(rowsError.message)) {
      ({ error: rowsError } = await supabase
        .from("personal_workout_exercises")
        .insert(rows.map(withoutSetColumns)));
    }

    if (rowsError) {
      setError("Workout saved, but the exercises did not save: " + rowsError.message);
      setIsSaving(false);
      return;
    }

    // PRs against everything logged before today.
    const best = new Map(groupByExercise(history).map((item) => [item.key, item]));
    const prs: string[] = [];
    workout.exercises.forEach((exercise) => {
      const before = best.get(normalizeExerciseName(exercise.name));
      if (!before) return;
      const done = exercise.sets.filter((set) => set.done);
      const top = Math.max(0, ...done.map((set) => parseLoad(set.weight)));
      const e1rm = Math.max(0, ...done.map((set) => estimateOneRepMax(parseLoad(set.weight), parseLoad(set.reps))));
      if (top > before.bestWeight) prs.push(`${exercise.name}: heaviest ever (${top})`);
      else if (e1rm > before.bestE1rm && before.bestE1rm > 0) prs.push(`${exercise.name}: best estimated 1RM (${e1rm})`);
    });

    setSummary({
      title,
      minutes,
      sets: doneSets.length,
      volume: Math.round(doneSets.reduce((sum, set) => sum + parseLoad(set.weight) * parseLoad(set.reps), 0)),
      prs,
      exercises: workout.exercises,
    });

    writeDraft(clientUserId, null);
    setRest(null);
    setIsSaving(false);
    setPhase("done");
    loadTrainingHistory(clientUserId).then(({ entries }) => setHistory(entries));
  }

  const banner = (
    <>
      {message && (
        <p className="mb-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{message}</p>
      )}
      {error && (
        <p className="mb-4 rounded-2xl border border-red-100 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>
      )}
    </>
  );

  if (phase === "done" && summary) {
    return (
      <section className={`${card} p-5 sm:p-6`}>
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <p className="text-sm text-muted">Workout saved</p>
            <h2 className="font-display text-2xl font-bold text-ink">{summary.title}</h2>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-3 gap-3">
          {[
            ["Time", `${summary.minutes} min`],
            ["Sets", String(summary.sets)],
            ["Volume", summary.volume ? summary.volume.toLocaleString() : "—"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-canvas p-3">
              <dt className="text-xs font-semibold text-muted">{label}</dt>
              <dd className="mt-1 font-display text-xl font-bold text-ink">{value}</dd>
            </div>
          ))}
        </dl>

        {summary.prs.length > 0 && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-bold text-amber-800">New personal records</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-amber-900">
              {summary.prs.map((pr) => (
                <li key={pr}>{pr}</li>
              ))}
            </ul>
          </div>
        )}

        {banner}

        <div className="mt-5 flex flex-wrap gap-2">
          {routinesAvailable && (
            <button
              type="button"
              className={btnGhost}
              onClick={() => {
                setWorkout({ title: summary.title, startedAt: Date.now(), exercises: summary.exercises });
                setPhase("design");
              }}
            >
              <Save className="h-4 w-4" /> Save as routine
            </button>
          )}
          <button type="button" className={btnPrimary} onClick={() => setPhase("home")}>
            Done
          </button>
          <Link to="/client-progress" className={btnGhost}>
            See progression
          </Link>
        </div>
      </section>
    );
  }

  if ((phase === "active" || phase === "design") && workout) {
    const designing = phase === "design";
    const doneCount = workout.exercises.reduce((sum, exercise) => sum + exercise.sets.filter((set) => set.done).length, 0);

    return (
      <section className="pb-24">
        <div className={`${card} sticky top-14 z-20 mb-4 p-3 sm:top-2 sm:p-4`}>
          <div className="flex items-center gap-3">
            <input
              value={workout.title}
              onChange={(event) => setWorkout({ ...workout, title: event.target.value })}
              placeholder={designing ? "Routine name (e.g. Upper body A)" : "Workout name"}
              className="h-11 min-w-0 flex-1 rounded-xl border border-line px-3 font-display text-lg font-bold text-ink outline-none focus:border-accent/50"
            />
            {!designing && (
              <div className="shrink-0 text-right">
                <p className="font-display text-xl font-bold tabular-nums text-ink">{formatElapsed(now - workout.startedAt)}</p>
                <p className="text-xs text-muted">{doneCount} sets done</p>
              </div>
            )}
          </div>
          {designing && (
            <p className="mt-2 text-xs text-muted">
              Design your routine: add exercises and set your target sets, reps and weight. Start it any time from Log activity.
            </p>
          )}
        </div>

        {banner}

        {workout.exercises.length === 0 ? (
          <div className={`${card} flex flex-col items-center p-8 text-center`}>
            <Dumbbell className="h-8 w-8 text-muted" />
            <p className="mt-2 font-semibold text-ink">No exercises yet</p>
            <p className="text-sm text-muted">Add exercises to start logging sets.</p>
          </div>
        ) : (
          <SetLogger
            exercises={workout.exercises}
            onChange={(exercises) => setWorkout({ ...workout, exercises })}
            previous={previous}
            onSetCompleted={(exercise) => {
              if (!designing && exercise.restSeconds > 0) {
                setRest({ seconds: exercise.restSeconds, id: Date.now() });
              }
            }}
          />
        )}

        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-accent/40 text-sm font-bold text-accent hover:bg-accent-soft"
        >
          <Plus className="h-4 w-4" /> Add exercises
        </button>

        <div className="mt-4 flex flex-wrap gap-2">
          {designing ? (
            <>
              <button type="button" className={btnPrimary} onClick={() => saveRoutine(false)}>
                <Save className="h-4 w-4" /> Save routine
              </button>
              <button
                type="button"
                className={btnGhost}
                onClick={() => start(workout.title || "Strength workout", workout.exercises, workout.routineId)}
                disabled={workout.exercises.length === 0}
              >
                <Play className="h-4 w-4" /> Start now
              </button>
              <button type="button" className={btnGhost} onClick={() => setPhase("home")}>
                Close
              </button>
            </>
          ) : (
            <>
              <button type="button" className={btnPrimary} onClick={finish} disabled={isSaving}>
                {isSaving ? "Saving..." : "Finish workout"}
              </button>
              {routinesAvailable && (
                <button type="button" className={btnGhost} onClick={() => saveRoutine(!workout.routineId)}>
                  <Save className="h-4 w-4" /> {workout.routineId ? "Update routine" : "Save as routine"}
                </button>
              )}
              <button type="button" className={`${btnGhost} text-red-700`} onClick={discard}>
                Discard
              </button>
            </>
          )}
        </div>

        {pickerOpen && (
          <ExercisePicker recent={recentNames} onPick={addExercises} onClose={() => setPickerOpen(false)} />
        )}
        {rest && <RestTimer key={rest.id} seconds={rest.seconds} onClose={() => setRest(null)} />}
      </section>
    );
  }

  // Home
  return (
    <section className="space-y-4">
      {banner}

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => start("Strength workout", [])}
          className="flex items-center gap-3 rounded-[18px] bg-accent p-5 text-left text-white hover:bg-accent-dark"
        >
          <Play className="h-6 w-6 shrink-0" />
          <span>
            <span className="block font-display text-lg font-bold">Start empty workout</span>
            <span className="block text-sm opacity-85">Add exercises as you go</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => design()}
          disabled={!routinesAvailable}
          className={`${card} flex items-center gap-3 p-5 text-left hover:bg-canvas disabled:opacity-60`}
        >
          <Pencil className="h-6 w-6 shrink-0 text-accent" />
          <span>
            <span className="block font-display text-lg font-bold text-ink">Design a routine</span>
            <span className="block text-sm text-muted">Build your own workout to reuse</span>
          </span>
        </button>
      </div>

      <div className={`${card} p-4 sm:p-5`}>
        <h2 className="font-display text-lg font-bold text-ink">My routines</h2>
        {!routinesAvailable ? (
          <p className="mt-2 text-sm text-muted">
            Routines will be available once your coach finishes the latest app update.
          </p>
        ) : routines.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No routines yet. Design one, or save a workout as a routine when you finish.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {routines.map((routine) => (
              <li key={routine.id} className="flex items-center gap-3 py-3">
                <div className="flex -space-x-3">
                  {routine.exercises.slice(0, 3).map((exercise) => (
                    <ExerciseImage key={exercise.name} name={exercise.name} size="sm" zoomable={false} className="ring-2 ring-white" />
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{routine.title}</p>
                  <p className="truncate text-xs text-muted">
                    {routine.exercises.map((exercise) => exercise.name).join(", ")}
                  </p>
                </div>
                <button type="button" onClick={() => design(routine)} aria-label={`Edit ${routine.title}`} className="rounded-lg p-2 text-muted hover:bg-canvas">
                  <Pencil className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => deleteRoutine(routine)} aria-label={`Delete ${routine.title}`} className="rounded-lg p-2 text-red-600 hover:bg-red-50">
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => start(routine.title, routineToExercises(routine), routine.id)}
                  className="inline-flex h-9 items-center gap-1 rounded-xl bg-accent px-3 text-sm font-bold text-white hover:bg-accent-dark"
                >
                  <Play className="h-4 w-4" /> Start
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {recentWorkouts.length > 0 && (
        <div className={`${card} p-4 sm:p-5`}>
          <h2 className="font-display text-lg font-bold text-ink">Repeat a recent workout</h2>
          <ul className="mt-3 divide-y divide-line">
            {recentWorkouts.map((item) => (
              <li key={`${item.date}${item.title}`} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{item.title}</p>
                  <p className="truncate text-xs text-muted">
                    {new Date(item.date).toLocaleDateString()} · {item.names.join(", ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    start(
                      item.title,
                      item.names.map((name) => newLogExercise(name, previous.get(normalizeExerciseName(name))))
                    )
                  }
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-line px-3 text-sm font-bold text-ink hover:bg-canvas"
                >
                  <Copy className="h-4 w-4" /> Repeat
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
