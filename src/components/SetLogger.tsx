import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Minus, Plus, Timer, Trash2, X } from "lucide-react";
import ExerciseImage from "./ExerciseImage";
import { normalizeExerciseName } from "../lib/exerciseImages";
import type { LoggedSet } from "../lib/sessions";
import {
  RPE_HINTS,
  RPE_OPTIONS,
  blankSet,
  targetSummary,
  type LogExercise,
} from "../lib/setLogging";

function setLabel(set?: LoggedSet) {
  if (!set) return "—";
  const parts = [set.weight, set.reps].filter(Boolean);
  if (parts.length === 0) return "—";
  return `${parts.join(" × ")}${set.rpe ? ` @${set.rpe}` : ""}`;
}

// Compact RPE chips, for the guided workout and anywhere one value is needed.
export function RpePicker({
  value,
  onChange,
  target,
}: {
  value: string;
  onChange: (value: string) => void;
  target?: string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-bold text-ink/80">How hard was it? (RPE)</p>
        {target && <p className="text-xs font-semibold text-accent">Target RPE {target}</p>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {["5", ...RPE_OPTIONS.filter((option) => !option.includes("."))].map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(value === option ? "" : option)}
            aria-pressed={value === option}
            className={`h-10 min-w-10 rounded-xl px-2 text-sm font-bold transition ${
              value === option
                ? "bg-accent text-white"
                : "border border-line bg-white text-ink hover:bg-accent-soft"
            }`}
          >
            {option}
          </button>
        ))}
      </div>
      <p className="mt-1.5 min-h-4 text-xs text-muted">
        {value ? RPE_HINTS[value] || "" : "10 = nothing left · 8 = 2 reps left · 6 = easy"}
      </p>
    </div>
  );
}

export function RestTimer({
  seconds,
  onClose,
}: {
  seconds: number;
  onClose: () => void;
}) {
  const [endsAt, setEndsAt] = useState(() => Date.now() + seconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  const buzzed = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));

  useEffect(() => {
    if (left === 0 && !buzzed.current) {
      buzzed.current = true;
      if ("vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
    }
  }, [left]);

  const minutes = Math.floor(left / 60);
  const secs = String(left % 60).padStart(2, "0");

  return (
    <div className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-md lg:bottom-6" role="status">
      <div
        className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-xl ${
          left === 0 ? "bg-emerald-600" : "bg-ink"
        }`}
      >
        <Timer className="h-5 w-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold opacity-80">{left === 0 ? "Rest done" : "Rest"}</p>
          <p className="font-display text-2xl font-bold tabular-nums">
            {minutes}:{secs}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEndsAt((current) => Math.max(Date.now(), current - 15000))}
          className="rounded-xl bg-white/15 px-3 py-2 text-sm font-bold hover:bg-white/25"
        >
          −15
        </button>
        <button
          type="button"
          onClick={() => setEndsAt((current) => Math.max(current, Date.now()) + 15000)}
          className="rounded-xl bg-white/15 px-3 py-2 text-sm font-bold hover:bg-white/25"
        >
          +15
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Skip rest"
          className="rounded-xl bg-white/15 p-2 hover:bg-white/25"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

type SetLoggerProps = {
  exercises: LogExercise[];
  onChange: (exercises: LogExercise[]) => void;
  // Last time's sets, keyed by normalized exercise name.
  previous?: Map<string, LoggedSet[]>;
  onSetCompleted?: (exercise: LogExercise) => void;
  weightUnit?: string;
  canReorder?: boolean;
  canRemove?: boolean;
};

export default function SetLogger({
  exercises,
  onChange,
  previous,
  onSetCompleted,
  weightUnit = "lbs",
  canReorder = true,
  canRemove = true,
}: SetLoggerProps) {
  function updateExercise(index: number, change: Partial<LogExercise>) {
    onChange(exercises.map((exercise, i) => (i === index ? { ...exercise, ...change } : exercise)));
  }

  function updateSet(exerciseIndex: number, setIndex: number, change: Partial<LoggedSet>) {
    const exercise = exercises[exerciseIndex];
    const sets = exercise.sets.map((set, i) => (i === setIndex ? { ...set, ...change } : set));
    updateExercise(exerciseIndex, { sets });
  }

  function toggleDone(exerciseIndex: number, setIndex: number) {
    const exercise = exercises[exerciseIndex];
    const set = exercise.sets[setIndex];
    const lastTime = previous?.get(normalizeExerciseName(exercise.name))?.[setIndex];
    const becomingDone = !set.done;

    // Ticking an empty set means "same as last time / the target".
    const filled: Partial<LoggedSet> = becomingDone
      ? {
          weight: set.weight || lastTime?.weight || "",
          reps: set.reps || lastTime?.reps || exercise.target?.reps || "",
        }
      : {};

    updateSet(exerciseIndex, setIndex, { ...filled, done: becomingDone });
    if (becomingDone) onSetCompleted?.(exercise);
  }

  function addSet(exerciseIndex: number) {
    const exercise = exercises[exerciseIndex];
    const last = exercise.sets[exercise.sets.length - 1];
    updateExercise(exerciseIndex, { sets: [...exercise.sets, blankSet(last)] });
  }

  function removeSet(exerciseIndex: number) {
    const exercise = exercises[exerciseIndex];
    if (exercise.sets.length <= 1) return;
    updateExercise(exerciseIndex, { sets: exercise.sets.slice(0, -1) });
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= exercises.length) return;
    const next = [...exercises];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  function remove(index: number) {
    if (!window.confirm(`Remove ${exercises[index].name || "this exercise"}?`)) return;
    onChange(exercises.filter((_, i) => i !== index));
  }

  const inputClass =
    "h-10 w-full min-w-0 rounded-lg border border-line bg-white px-2 text-center text-sm font-semibold text-ink outline-none focus:border-accent/50 focus:ring-2 focus:ring-accent/15";

  return (
    <div className="space-y-4">
      {exercises.map((exercise, exerciseIndex) => {
        const lastTime = previous?.get(normalizeExerciseName(exercise.name)) || [];
        const doneCount = exercise.sets.filter((set) => set.done).length;
        const summary = targetSummary(exercise.target);

        return (
          <section key={exercise.key} className="rounded-[18px] border border-line bg-white p-3 sm:p-4">
            <div className="flex items-start gap-3">
              <ExerciseImage name={exercise.name} imageUrl={exercise.imageUrl} size="md" />

              <div className="min-w-0 flex-1">
                {exercise.section && (
                  <p className="text-[11px] font-bold uppercase tracking-wide text-accent">
                    {exercise.section}
                  </p>
                )}
                <h3 className="break-words font-display text-lg font-bold leading-tight text-ink">
                  {exercise.name || "Unnamed exercise"}
                </h3>
                {summary && <p className="mt-0.5 text-sm text-muted">Target: {summary}</p>}
                {exercise.target?.notes && (
                  <p className="mt-1 text-xs leading-5 text-muted">Coach: {exercise.target.notes}</p>
                )}
                <p className="mt-1 text-xs font-semibold text-muted">
                  {doneCount}/{exercise.sets.length} sets done
                </p>
              </div>

              {(canReorder || canRemove) && (
                <div className="flex shrink-0 flex-col gap-1">
                  {canReorder && (
                    <>
                      <button
                        type="button"
                        onClick={() => move(exerciseIndex, -1)}
                        disabled={exerciseIndex === 0}
                        aria-label="Move up"
                        className="rounded-lg p-1.5 text-muted hover:bg-canvas disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(exerciseIndex, 1)}
                        disabled={exerciseIndex === exercises.length - 1}
                        aria-label="Move down"
                        className="rounded-lg p-1.5 text-muted hover:bg-canvas disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  {canRemove && (
                    <button
                      type="button"
                      onClick={() => remove(exerciseIndex)}
                      aria-label="Remove exercise"
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="mt-3">
              <div className="grid grid-cols-[1.75rem_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_2.5rem] items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-wide text-muted">
                <span>Set</span>
                <span>Previous</span>
                <span className="text-center">{weightUnit}</span>
                <span className="text-center">Reps</span>
                <span className="text-center">RPE</span>
                <span className="sr-only">Done</span>
              </div>

              <div className="mt-1 space-y-1">
                {exercise.sets.map((set, setIndex) => {
                  const prev = lastTime[setIndex];
                  return (
                    <div
                      key={setIndex}
                      className={`grid grid-cols-[1.75rem_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_2.5rem] items-center gap-1.5 rounded-xl px-1 py-1 transition ${
                        set.done ? "bg-emerald-50" : ""
                      }`}
                    >
                      <span className="text-center text-sm font-bold text-ink">{setIndex + 1}</span>
                      <button
                        type="button"
                        disabled={!prev}
                        onClick={() =>
                          prev && updateSet(exerciseIndex, setIndex, { weight: prev.weight, reps: prev.reps })
                        }
                        title={prev ? "Use last time's numbers" : undefined}
                        className="truncate text-left text-xs font-semibold text-muted enabled:hover:text-accent"
                      >
                        {setLabel(prev)}
                      </button>
                      <input
                        inputMode="decimal"
                        value={set.weight}
                        placeholder={prev?.weight || exercise.target?.weight || "0"}
                        onChange={(event) => updateSet(exerciseIndex, setIndex, { weight: event.target.value })}
                        aria-label={`Set ${setIndex + 1} weight`}
                        className={inputClass}
                      />
                      <input
                        inputMode="numeric"
                        value={set.reps}
                        placeholder={prev?.reps || exercise.target?.reps || "0"}
                        onChange={(event) => updateSet(exerciseIndex, setIndex, { reps: event.target.value })}
                        aria-label={`Set ${setIndex + 1} reps`}
                        className={inputClass}
                      />
                      <select
                        value={set.rpe || ""}
                        onChange={(event) => updateSet(exerciseIndex, setIndex, { rpe: event.target.value })}
                        aria-label={`Set ${setIndex + 1} RPE`}
                        className={`${inputClass} px-0.5`}
                      >
                        <option value="">–</option>
                        {["5", ...RPE_OPTIONS].map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => toggleDone(exerciseIndex, setIndex)}
                        aria-pressed={set.done}
                        aria-label={`Mark set ${setIndex + 1} ${set.done ? "not done" : "done"}`}
                        className={`flex h-10 w-10 items-center justify-center rounded-lg transition ${
                          set.done
                            ? "bg-emerald-600 text-white"
                            : "border border-line bg-white text-muted hover:bg-canvas"
                        }`}
                      >
                        <Check className="h-5 w-5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => addSet(exerciseIndex)}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-canvas text-sm font-semibold text-ink hover:bg-accent-soft"
                >
                  <Plus className="h-4 w-4" /> Add set
                </button>
                <button
                  type="button"
                  onClick={() => removeSet(exerciseIndex)}
                  disabled={exercise.sets.length <= 1}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-canvas px-3 text-sm font-semibold text-ink hover:bg-accent-soft disabled:opacity-40"
                  aria-label="Remove last set"
                >
                  <Minus className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <label className="flex items-center gap-1 text-xs font-semibold text-muted">
                  <Timer className="h-3.5 w-3.5" /> Rest
                  <select
                    value={exercise.restSeconds}
                    onChange={(event) =>
                      updateExercise(exerciseIndex, { restSeconds: Number(event.target.value) })
                    }
                    className="rounded-lg border border-line bg-white px-1.5 py-1 text-xs font-semibold text-ink"
                  >
                    {[0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map((value) => (
                      <option key={value} value={value}>
                        {value === 0 ? "Off" : value < 60 ? `${value}s` : `${value / 60} min`}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  value={exercise.notes}
                  onChange={(event) => updateExercise(exerciseIndex, { notes: event.target.value })}
                  placeholder="Notes"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-white px-2 text-xs text-ink outline-none focus:border-accent/50"
                />
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
