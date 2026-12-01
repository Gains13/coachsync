import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, Eye, EyeOff, Users } from "lucide-react";
import TrainerLayout from "../components/TrainerLayout";
import PageHeader from "../components/ui/PageHeader";
import SetLogger, { RestTimer } from "../components/SetLogger";
import { makeKey, parseRestSeconds, type LogExercise } from "../lib/setLogging";
import ExercisePicker from "../components/ExercisePicker";
import { btnGhost, btnPrimary, card } from "../components/ui/styles";
import { supabase } from "../lib/supabaseClient";
import { trainerPost } from "../lib/trainerApi";
import { loadTrainingHistory, previousSetsByExercise, type HistoryEntry } from "../lib/trainingHistory";
import { normalizeExerciseName } from "../lib/exerciseImages";
import { asCoachingType, type CoachingType } from "../lib/coaching";
import type { LoggedSet } from "../lib/sessions";

type PlanExerciseRow = {
  id: string;
  section: string | null;
  exercise_name: string | null;
  sets: string | null;
  reps: string | null;
  weight: string | null;
  rest: string | null;
  rpe?: string | null;
  image_url?: string | null;
  trainer_notes?: string | null;
  exercise_order: number | null;
};

const DRAFT_PREFIX = "coachsync-run-workout-";

function readDraft(workoutId: string) {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + workoutId);
    return raw ? (JSON.parse(raw) as { exercises: LogExercise[]; notes: string }) : null;
  } catch {
    return null;
  }
}

function writeDraft(workoutId: string, value: { exercises: LogExercise[]; notes: string } | null) {
  try {
    if (value) localStorage.setItem(DRAFT_PREFIX + workoutId, JSON.stringify(value));
    else localStorage.removeItem(DRAFT_PREFIX + workoutId);
  } catch {
    // Not critical: the session just won't survive a reload.
  }
}

function plannedSetCount(value?: string | null) {
  const count = Number.parseInt(String(value || "").match(/\d+/)?.[0] || "", 10);
  return Math.min(Math.max(count || 3, 1), 12);
}

// Planned weight like "45 lbs" pre-fills the set; ranges and words stay as hints.
function prefillWeight(value?: string | null) {
  const text = String(value || "").trim();
  return /^\d+(\.\d+)?\s*(lbs?|kgs?)?$/i.test(text) ? text.replace(/\s*(lbs?|kgs?)$/i, "") : "";
}

function toLogExercise(row: PlanExerciseRow, previous?: LoggedSet[]): LogExercise {
  const count = plannedSetCount(row.sets);
  const weight = prefillWeight(row.weight);
  return {
    key: row.id || makeKey(),
    exerciseId: row.id,
    name: row.exercise_name || "Exercise",
    section: row.section || "",
    imageUrl: row.image_url || null,
    target: {
      sets: row.sets || "",
      reps: row.reps || "",
      weight: row.weight || "",
      rpe: row.rpe || "",
      rest: row.rest || "",
      notes: row.trainer_notes || "",
    },
    sets: Array.from({ length: count }, (_, index) => ({
      weight: weight || previous?.[index]?.weight || "",
      reps: "",
      rpe: "",
      done: false,
    })),
    notes: "",
    restSeconds: parseRestSeconds(row.rest, 90),
  };
}

export default function TrainerRunWorkout() {
  const { clientUserId = "", workoutId = "" } = useParams();
  const navigate = useNavigate();

  const [clientName, setClientName] = useState("Client");
  const [coachingType, setCoachingType] = useState<CoachingType>("online");
  const [title, setTitle] = useState("");
  const [exercises, setExercises] = useState<LogExercise[]>([]);
  const [plannedById, setPlannedById] = useState<Map<string, PlanExerciseRow>>(new Map());
  const [notes, setNotes] = useState("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [existingSubmissionId, setExistingSubmissionId] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [rest, setRest] = useState<{ seconds: number; id: number } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientUserId, workoutId]);

  useEffect(() => {
    if (!isLoading && !existingSubmissionId && exercises.length) writeDraft(workoutId, { exercises, notes });
  }, [exercises, notes, isLoading, existingSubmissionId, workoutId]);

  async function load() {
    setIsLoading(true);
    setError("");

    const [profileResult, workoutResult, submissionResult, historyResult] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", clientUserId).maybeSingle(),
      supabase
        .from("client_plan_workouts")
        .select("id, title, client_plan_exercises(*)")
        .eq("id", workoutId)
        .maybeSingle(),
      supabase
        .from("workout_submissions")
        .select("id")
        .eq("client_user_id", clientUserId)
        .eq("workout_id", workoutId)
        .limit(1)
        .maybeSingle(),
      loadTrainingHistory(clientUserId),
    ]);

    const profile = profileResult.data as { full_name?: string; coaching_type?: string } | null;
    setClientName(profile?.full_name || "Client");
    setCoachingType(asCoachingType(profile?.coaching_type));
    setHistory(historyResult.entries);
    setExistingSubmissionId((submissionResult.data as { id?: string } | null)?.id || "");

    if (workoutResult.error || !workoutResult.data) {
      setError(workoutResult.error?.message || "Workout not found.");
      setIsLoading(false);
      return;
    }

    const workout = workoutResult.data as { title: string; client_plan_exercises: PlanExerciseRow[] };
    const rows = [...(workout.client_plan_exercises || [])].sort(
      (a, b) => (a.exercise_order || 0) - (b.exercise_order || 0)
    );
    const previous = previousSetsByExercise(historyResult.entries);

    setTitle(workout.title);
    setPlannedById(new Map(rows.map((row) => [row.id, row])));

    const draft = readDraft(workoutId);
    if (draft?.exercises?.length) {
      setExercises(draft.exercises);
      setNotes(draft.notes || "");
    } else {
      setExercises(rows.map((row) => toLogExercise(row, previous.get(normalizeExerciseName(row.exercise_name || "")))));
    }

    setIsLoading(false);
  }

  const previous = useMemo(() => previousSetsByExercise(history), [history]);
  const recentNames = useMemo(
    () => Array.from(new Set([...history].reverse().map((entry) => entry.exerciseName))),
    [history]
  );

  const doneSets = exercises.reduce((sum, exercise) => sum + exercise.sets.filter((set) => set.done).length, 0);
  const totalSets = exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);

  async function complete() {
    if (doneSets === 0) {
      setError("Tick the sets your client completed before finishing.");
      return;
    }

    const releaseNote =
      coachingType === "in_person"
        ? `\n\nThis releases "${title}" to ${clientName}'s app with today's numbers.`
        : "";
    if (!window.confirm(`Complete this session for ${clientName}?${releaseNote}`)) return;

    setIsSaving(true);
    setError("");

    const { data, error: saveError } = await trainerPost<{ submissionId?: string }>(
      "/api/trainer-complete-workout",
      {
        clientUserId,
        workoutId,
        sessionNotes: notes,
        loggedExercises: exercises.map((exercise) => {
          const planned = exercise.exerciseId ? plannedById.get(exercise.exerciseId) : undefined;
          return {
            exerciseId: exercise.exerciseId || "",
            exerciseName: exercise.name,
            plannedSets: planned?.sets || "",
            plannedReps: planned?.reps || "",
            plannedWeight: planned?.weight || "",
            plannedRest: planned?.rest || "",
            notes: exercise.notes,
            sets: exercise.sets,
          };
        }),
      }
    );

    setIsSaving(false);

    if (saveError || !data?.submissionId) {
      setError(saveError || "The session was not saved.");
      return;
    }

    writeDraft(workoutId, null);
    navigate(`/workout-history/${data.submissionId}`);
  }

  if (isLoading) {
    return (
      <TrainerLayout>
        <p className={`${card} p-6 text-sm font-semibold text-muted`}>Loading session...</p>
      </TrainerLayout>
    );
  }

  return (
    <TrainerLayout>
      <PageHeader
        backTo="/programming"
        backLabel="Weekly programming"
        eyebrow={clientName}
        title={title || "Run session"}
        description="Log what your client actually lifts, set by set. Tap a Previous value to copy it."
      />

      <div className={`${card} mb-4 flex flex-wrap items-center gap-3 p-4`}>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
            coachingType === "in_person" ? "bg-amber-50 text-amber-800" : "bg-accent-soft text-accent"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          {coachingType === "in_person" ? "In-person client" : "Online client"}
        </span>
        <span className="inline-flex items-center gap-1.5 text-sm text-muted">
          {coachingType === "in_person" ? (
            <>
              <EyeOff className="h-4 w-4" /> Hidden from {clientName.split(" ")[0]} until you complete it
            </>
          ) : (
            <>
              <Eye className="h-4 w-4" /> Already visible in their app
            </>
          )}
        </span>
        <span className="ml-auto text-sm font-semibold text-ink">
          {doneSets}/{totalSets} sets
        </span>
      </div>

      {existingSubmissionId && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <CheckCircle2 className="h-5 w-5 text-emerald-700" />
          <p className="flex-1 text-sm font-semibold text-emerald-800">This workout has already been completed.</p>
          <Link to={`/workout-history/${existingSubmissionId}`} className={btnGhost}>
            View result
          </Link>
        </div>
      )}

      {error && (
        <p className="mb-4 rounded-2xl border border-red-100 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>
      )}

      {!existingSubmissionId && (
        <div className="pb-24">
          <SetLogger
            exercises={exercises}
            onChange={setExercises}
            previous={previous}
            onSetCompleted={(exercise) =>
              exercise.restSeconds > 0 && setRest({ seconds: exercise.restSeconds, id: Date.now() })
            }
          />

          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-xl border-2 border-dashed border-accent/40 text-sm font-bold text-accent hover:bg-accent-soft"
          >
            + Add an exercise
          </button>

          <label className="mt-4 block">
            <span className="mb-2 block text-sm font-bold text-ink/80">Session notes for {clientName.split(" ")[0]}</span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              placeholder="How it went, cues, what to focus on next time"
              className="w-full rounded-2xl border border-line bg-white p-3 text-sm outline-none focus:border-accent/50"
            />
          </label>

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={complete} disabled={isSaving} className={btnPrimary}>
              {isSaving
                ? "Saving..."
                : coachingType === "in_person"
                ? "Complete & release to client"
                : "Complete session"}
            </button>
            <button
              type="button"
              className={btnGhost}
              onClick={() => {
                if (!window.confirm("Reset to the programmed workout? Logged sets will be cleared.")) return;
                writeDraft(workoutId, null);
                load();
              }}
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {pickerOpen && (
        <ExercisePicker
          recent={recentNames}
          onClose={() => setPickerOpen(false)}
          onPick={(names) => {
            setPickerOpen(false);
            setExercises((current) => [
              ...current,
              ...names.map((name) => ({
                key: makeKey(),
                name,
                sets: Array.from({ length: 3 }, () => ({ weight: "", reps: "", rpe: "", done: false })),
                notes: "",
                restSeconds: 90,
              })),
            ]);
          }}
        />
      )}
      {rest && <RestTimer key={rest.id} seconds={rest.seconds} onClose={() => setRest(null)} />}
    </TrainerLayout>
  );
}
