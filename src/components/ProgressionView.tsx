import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, CircleDot, EyeOff, Lock, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import {
  groupByExercise,
  loadTrainingHistory,
  type ExerciseProgress,
  type HistoryEntry,
  type HistorySource,
} from "../lib/trainingHistory";
import type { CoachingType } from "../lib/coaching";
import ExerciseImage from "./ExerciseImage";
import { card } from "./ui/styles";

type Audience = "client" | "trainer";
type Metric = "e1rm" | "top" | "volume";

const METRICS: Record<Metric, { label: string; short: string; pick: (entry: HistoryEntry) => number }> = {
  e1rm: { label: "Estimated 1 rep max", short: "Est. 1RM", pick: (entry) => entry.bestE1rm },
  top: { label: "Heaviest set", short: "Top set", pick: (entry) => entry.topWeight },
  volume: { label: "Volume (weight × reps)", short: "Volume", pick: (entry) => entry.volume },
};

const SOURCE_LABELS: Record<HistorySource, string> = {
  program: "Program",
  session: "Session",
  personal: "Own workout",
};

type PlanWorkout = { id: string; title: string; order: number; state: "done" | "started" | "todo" };
type PlanWeek = { id: string; number: number; locked: boolean; workouts: PlanWorkout[] };

function fmtDate(value: string, withYear = false) {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

function fmtNumber(value: number) {
  return value >= 1000 ? value.toLocaleString() : String(Math.round(value * 10) / 10);
}

// ---------- Charts ----------

function Sparkline({ values }: { values: number[] }) {
  const points = values.filter((value) => value > 0);
  if (points.length < 2) return <span className="block h-8 w-20" aria-hidden="true" />;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const d = points
    .map((value, index) => {
      const x = (index / (points.length - 1)) * 76 + 2;
      const y = 30 - ((value - min) / span) * 26;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 80 32" className="h-8 w-20 shrink-0" aria-hidden="true">
      <path d={d} fill="none" stroke="var(--color-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function niceTicks(min: number, max: number, count = 4) {
  const span = max - min || Math.max(max, 1);
  const rough = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => span / s <= count) || rough;
  const start = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= max + step * 0.001; value += step) ticks.push(Math.round(value * 100) / 100);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

function LineChart({ entries, metric }: { entries: HistoryEntry[]; metric: Metric }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const points = entries
    .map((entry) => ({ entry, value: METRICS[metric].pick(entry) }))
    .filter((point) => point.value > 0);

  if (points.length === 0) {
    return (
      <p className="rounded-2xl bg-canvas p-5 text-sm text-muted">
        No weighted sets logged for this measure yet{metric === "e1rm" ? " (est. 1RM needs sets of 1–12 reps)" : ""}.
      </p>
    );
  }

  const height = 220;
  const pad = { top: 16, right: 16, bottom: 28, left: 44 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const values = points.map((point) => point.value);
  const ticks = niceTicks(Math.min(...values) * 0.95, Math.max(...values));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  const x = (index: number) => pad.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const y = (value: number) => pad.top + innerH - ((value - yMin) / (yMax - yMin || 1)) * innerH;

  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(point.value)}`).join(" ");
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.floor(innerW / 70)));
  const best = values.indexOf(Math.max(...values));
  const active = hover !== null ? points[hover] : null;

  function onMove(event: React.PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    points.forEach((_, index) => {
      if (Math.abs(x(index) - px) < Math.abs(x(nearest) - px)) nearest = index;
    });
    setHover(nearest);
  }

  return (
    <div ref={wrapRef} className="relative">
      <svg
        width={width}
        height={height}
        className="block touch-none select-none"
        role="img"
        aria-label={`${METRICS[metric].label} over time, ${points.length} sessions, best ${fmtNumber(values[best])}`}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" strokeWidth="1" />
            <text x={pad.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px]">
              {fmtNumber(tick)}
            </text>
          </g>
        ))}
        {points.map((point, index) =>
          index % labelEvery === 0 || index === points.length - 1 ? (
            <text key={index} x={x(index)} y={height - 8} textAnchor="middle" className="fill-muted text-[11px]">
              {fmtDate(point.entry.date)}
            </text>
          ) : null
        )}

        {active && hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + innerH} stroke="var(--color-ink)" strokeOpacity="0.25" strokeWidth="1" />
        )}

        <path d={path} fill="none" stroke="var(--color-accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((point, index) => (
          <circle
            key={index}
            cx={x(index)}
            cy={y(point.value)}
            r={hover === index ? 6 : 4}
            fill="var(--color-accent)"
            stroke="var(--dm-surface, #fff)"
            strokeWidth="2"
          />
        ))}

        <text x={x(best)} y={y(values[best]) - 10} textAnchor="middle" className="fill-ink text-[11px] font-bold">
          Best {fmtNumber(values[best])}
        </text>
      </svg>

      {active && hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-48 rounded-xl border border-line bg-white p-3 text-xs shadow-lg"
          style={{ left: Math.min(Math.max(x(hover) - 96, 0), width - 192) }}
        >
          <p className="font-bold text-ink">{fmtDate(active.entry.date, true)}</p>
          <p className="truncate text-muted">{active.entry.workoutTitle}</p>
          <p className="mt-1 font-display text-lg font-bold text-ink">
            {fmtNumber(active.value)} <span className="text-xs font-semibold text-muted">{METRICS[metric].short}</span>
          </p>
          <p className="text-muted">
            {active.entry.sets.length} sets{active.entry.rpe ? ` · RPE ${active.entry.rpe}` : ""}
          </p>
        </div>
      )}
    </div>
  );
}

// ---------- Plan ----------

async function loadPlan(clientUserId: string) {
  const { data: plan } = await supabase
    .from("training_plans")
    .select("id, name, planned_weeks")
    .eq("client_user_id", clientUserId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const [weeksResult, submissionsResult, draftsResult] = await Promise.all([
    supabase
      .from("client_plan_weeks")
      .select("id, plan_id, week_number, status, client_plan_workouts(id, title, workout_order)")
      .eq("client_user_id", clientUserId),
    supabase.from("workout_submissions").select("workout_id").eq("client_user_id", clientUserId),
    supabase.from("workout_drafts").select("workout_id").eq("client_user_id", clientUserId),
  ]);

  type Row = {
    id: string;
    plan_id: string | null;
    week_number: number;
    status: string;
    client_plan_workouts: { id: string; title: string; workout_order: number }[] | null;
  };

  const done = new Set(((submissionsResult.data || []) as { workout_id: string | null }[]).map((row) => row.workout_id));
  const started = new Set(((draftsResult.data || []) as { workout_id: string | null }[]).map((row) => row.workout_id));
  const rows = (weeksResult.data || []) as Row[];
  const planRows = plan ? rows.filter((row) => row.plan_id === plan.id) : [];

  const weeks: PlanWeek[] = (planRows.length ? planRows : rows)
    .map((row) => ({
      id: row.id,
      number: row.week_number,
      locked: row.status === "locked",
      workouts: [...(row.client_plan_workouts || [])]
        .sort((a, b) => a.workout_order - b.workout_order)
        .map((workout) => ({
          id: workout.id,
          title: workout.title,
          order: workout.workout_order,
          state: (done.has(workout.id) ? "done" : started.has(workout.id) ? "started" : "todo") as PlanWorkout["state"],
        })),
    }))
    .filter((week) => week.workouts.length > 0)
    .sort((a, b) => a.number - b.number);

  return {
    plan: plan as { id: string; name: string; planned_weeks: number | null } | null,
    weeks,
  };
}

function PlanSection({
  audience,
  coachingType,
  clientUserId,
  plan,
  weeks,
}: {
  audience: Audience;
  coachingType: CoachingType;
  clientUserId: string;
  plan: { name: string; planned_weeks: number | null } | null;
  weeks: PlanWeek[];
}) {
  const inPersonClientView = audience === "client" && coachingType === "in_person";
  const currentIndex = Math.max(
    0,
    weeks.findIndex((week) => week.workouts.some((workout) => workout.state !== "done"))
  );
  const totalWeeks = Math.max(plan?.planned_weeks || 0, weeks[weeks.length - 1]?.number || 0);

  // Clients don't see locked weeks; trainers see everything.
  const shown = audience === "client" ? weeks.filter((week) => !week.locked) : weeks;
  const allDone = weeks.flatMap((week) => week.workouts).filter((workout) => workout.state === "done").length;
  const allWorkouts = weeks.reduce((sum, week) => sum + week.workouts.length, 0);

  if (weeks.length === 0) {
    return (
      <section className={`${card} p-5`}>
        <h2 className="font-display text-xl font-bold text-ink">Workout plan</h2>
        <p className="mt-2 text-sm text-muted">
          {audience === "client" ? "Your coach hasn't programmed a plan yet." : "No plan programmed yet."}
        </p>
      </section>
    );
  }

  return (
    <section className={`${card} p-4 sm:p-5`}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm text-muted">{plan?.name || "Workout plan"}</p>
          <h2 className="font-display text-xl font-bold text-ink">
            Week {weeks[currentIndex]?.number || 1}
            {totalWeeks ? <span className="text-muted"> of {totalWeeks}</span> : null}
          </h2>
        </div>
        {!inPersonClientView && (
          <p className="text-sm font-semibold text-ink">
            {allDone}/{allWorkouts} workouts done
          </p>
        )}
      </div>

      {totalWeeks > 0 && (
        <div className="mt-3 flex gap-1" aria-hidden="true">
          {Array.from({ length: totalWeeks }, (_, index) => {
            const week = weeks.find((item) => item.number === index + 1);
            const complete = week && week.workouts.every((workout) => workout.state === "done");
            const isCurrent = week && week === weeks[currentIndex];
            return (
              <span
                key={index}
                className={`h-2 flex-1 rounded-full ${
                  complete ? "bg-accent" : isCurrent ? "bg-accent/40" : "bg-canvas"
                }`}
              />
            );
          })}
        </div>
      )}

      {inPersonClientView && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
          <EyeOff className="mt-0.5 h-4 w-4 shrink-0" />
          Your coach runs these workouts with you in person. Each one appears here after your session, with the weights you lifted.
        </p>
      )}

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {shown
          .filter((_week, index) => audience === "trainer" || index >= Math.max(0, shown.indexOf(weeks[currentIndex]) - 1))
          .slice(0, audience === "trainer" ? 999 : 4)
          .map((week) => {
            const visible = inPersonClientView ? week.workouts.filter((workout) => workout.state === "done") : week.workouts;
            const hiddenCount = week.workouts.length - visible.length;
            return (
              <div key={week.id} className={`rounded-2xl p-3 ${week === weeks[currentIndex] ? "bg-accent-soft" : "bg-canvas"}`}>
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                  Week {week.number}
                  {week === weeks[currentIndex] && <span className="text-accent">· Current</span>}
                  {week.locked && (
                    <span className="inline-flex items-center gap-0.5 text-amber-700">
                      <Lock className="h-3 w-3" /> Locked
                    </span>
                  )}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {visible.map((workout) => (
                    <li key={workout.id} className="flex items-center gap-2 rounded-xl bg-white px-2.5 py-2 text-sm">
                      {workout.state === "done" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Done" />
                      ) : workout.state === "started" ? (
                        <CircleDot className="h-4 w-4 shrink-0 text-accent" aria-label="In progress" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-muted" aria-label="To do" />
                      )}
                      <span className="min-w-0 flex-1 truncate font-semibold text-ink">{workout.title}</span>
                      {audience === "trainer" && workout.state !== "done" && (
                        <Link to={`/clients/${clientUserId}/run/${workout.id}`} className="shrink-0 text-xs font-bold text-accent hover:underline">
                          Run
                        </Link>
                      )}
                      {audience === "trainer" && (
                        <Link to={`/edit-workout/${workout.id}`} className="shrink-0 text-xs font-bold text-muted hover:underline">
                          Edit
                        </Link>
                      )}
                    </li>
                  ))}
                  {hiddenCount > 0 && (
                    <li className="flex items-center gap-2 rounded-xl border border-dashed border-line px-2.5 py-2 text-sm text-muted">
                      <EyeOff className="h-4 w-4 shrink-0" />
                      {hiddenCount} coach-led session{hiddenCount === 1 ? "" : "s"}
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
      </div>
    </section>
  );
}

// ---------- Main ----------

export default function ProgressionView({
  clientUserId,
  audience,
  coachingType = "online",
}: {
  clientUserId: string;
  audience: Audience;
  coachingType?: CoachingType;
}) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof loadPlan>> | null>(null);
  const [selectedKey, setSelectedKey] = useState("");
  const [metric, setMetric] = useState<Metric>("e1rm");
  const [query, setQuery] = useState("");
  const [loadedFor, setLoadedFor] = useState("");
  const [now] = useState(() => Date.now());
  const isLoading = loadedFor !== clientUserId;

  useEffect(() => {
    if (!clientUserId) return;
    let cancelled = false;
    Promise.all([loadTrainingHistory(clientUserId), loadPlan(clientUserId)]).then(([history, planData]) => {
      if (cancelled) return;
      setEntries(history.entries);
      setPlan(planData);
      setLoadedFor(clientUserId);
    });
    return () => {
      cancelled = true;
    };
  }, [clientUserId]);

  const exercises = useMemo(() => groupByExercise(entries), [entries]);
  const selected: ExerciseProgress | undefined =
    exercises.find((exercise) => exercise.key === selectedKey) ||
    exercises.find((exercise) => exercise.entries.length > 1 && exercise.bestWeight > 0) ||
    exercises[0];

  // Est. 1RM needs weighted sets of 1-12 reps; fall back when there are none.
  const shownMetric: Metric =
    selected && metric === "e1rm" && selected.bestE1rm === 0
      ? selected.bestWeight > 0
        ? "top"
        : "volume"
      : metric;

  const stats = useMemo(() => {
    const monthAgo = now - 30 * 86400000;
    const recent = entries.filter((entry) => new Date(entry.date).getTime() >= monthAgo);
    const days = new Set(recent.map((entry) => entry.date.slice(0, 10)));
    const rpes = recent.map((entry) => entry.rpe).filter((value): value is number => !!value);
    return {
      workouts: days.size,
      sets: recent.reduce((sum, entry) => sum + entry.sets.length, 0),
      prs: exercises.filter((exercise) => exercise.prRecently).length,
      rpe: rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null,
    };
  }, [entries, exercises, now]);

  if (isLoading) {
    return <p className={`${card} p-6 text-sm font-semibold text-muted`}>Loading plan and progression...</p>;
  }

  const filtered = exercises.filter((exercise) => exercise.exerciseName.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="space-y-4">
      {plan && (
        <PlanSection
          audience={audience}
          coachingType={coachingType}
          clientUserId={clientUserId}
          plan={plan.plan}
          weeks={plan.weeks}
        />
      )}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Training days", String(stats.workouts), "last 30 days"],
          ["Sets logged", String(stats.sets), "last 30 days"],
          ["Lifts with a new PR", String(stats.prs), "last 14 days"],
          ["Average RPE", stats.rpe ? String(stats.rpe) : "—", "last 30 days"],
        ].map(([label, value, sub]) => (
          <div key={label} className={`${card} p-4`}>
            <p className="text-xs font-semibold text-muted">{label}</p>
            <p className="mt-1 font-display text-2xl font-bold text-ink">{value}</p>
            <p className="text-xs text-muted">{sub}</p>
          </div>
        ))}
      </section>

      {exercises.length === 0 ? (
        <section className={`${card} p-6 text-sm text-muted`}>
          No lifts logged yet. Progression appears after the first completed workout with weights.
        </section>
      ) : (
        <section className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div className={`${card} p-3`}>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find an exercise"
              className="mb-2 h-10 w-full rounded-xl border border-line px-3 text-sm outline-none focus:border-accent/50"
            />
            <ul className="max-h-[28rem] space-y-1 overflow-y-auto">
              {filtered.map((exercise) => (
                <li key={exercise.key}>
                  <button
                    type="button"
                    onClick={() => setSelectedKey(exercise.key)}
                    aria-pressed={selected?.key === exercise.key}
                    className={`flex w-full items-center gap-2 rounded-xl p-2 text-left ${
                      selected?.key === exercise.key ? "bg-accent-soft" : "hover:bg-canvas"
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 truncate text-sm font-semibold text-ink">
                        {exercise.prRecently && <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-label="Recent PR" />}
                        <span className="truncate">{exercise.exerciseName}</span>
                      </span>
                      <span className="block text-xs text-muted">
                        {exercise.entries.length}× · last {fmtDate(exercise.latest.date)}
                        {exercise.changePercent !== null && (
                          <span className={exercise.changePercent >= 0 ? " text-emerald-700" : " text-red-700"}>
                            {" "}· {exercise.changePercent >= 0 ? "+" : ""}
                            {exercise.changePercent}%
                          </span>
                        )}
                      </span>
                    </span>
                    <Sparkline values={exercise.entries.map((entry) => entry.bestE1rm || entry.topWeight)} />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {selected && (
            <div className={`${card} min-w-0 p-4 sm:p-5`}>
              <div className="flex items-start gap-3">
                <ExerciseImage name={selected.exerciseName} size="md" />
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-xl font-bold text-ink">{selected.exerciseName}</h3>
                  <p className="text-sm text-muted">
                    Best set {selected.bestWeight ? fmtNumber(selected.bestWeight) : "—"}
                    {selected.bestE1rm ? ` · est. 1RM ${fmtNumber(selected.bestE1rm)}` : ""}
                  </p>
                  {selected.changePercent !== null && (
                    <p
                      className={`mt-1 inline-flex items-center gap-1 text-sm font-bold ${
                        selected.changePercent >= 0 ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {selected.changePercent >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                      {selected.changePercent >= 0 ? "+" : ""}
                      {selected.changePercent}% since first logged
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Measure">
                {(Object.keys(METRICS) as Metric[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={shownMetric === key}
                    onClick={() => setMetric(key)}
                    className={`h-8 rounded-full px-3 text-xs font-bold ${
                      shownMetric === key ? "bg-ink text-white" : "border border-line bg-white text-ink hover:bg-canvas"
                    }`}
                  >
                    {METRICS[key].short}
                  </button>
                ))}
              </div>

              <p className="mt-3 text-sm font-semibold text-ink">{METRICS[shownMetric].label}</p>
              <div className="mt-1 overflow-hidden">
                <LineChart entries={selected.entries} metric={shownMetric} />
              </div>

              <details className="mt-4" open={selected.entries.length <= 6}>
                <summary className="cursor-pointer text-sm font-bold text-accent">History table</summary>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[30rem] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-muted">
                      <tr>
                        <th className="py-2 pr-3 font-semibold">Date</th>
                        <th className="py-2 pr-3 font-semibold">Sets</th>
                        <th className="py-2 pr-3 text-right font-semibold">Top</th>
                        <th className="py-2 pr-3 text-right font-semibold">Est. 1RM</th>
                        <th className="py-2 pr-3 text-right font-semibold">RPE</th>
                        <th className="py-2 font-semibold">From</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {[...selected.entries].reverse().map((entry, index) => (
                        <tr key={`${entry.date}${index}`}>
                          <td className="py-2 pr-3 whitespace-nowrap text-ink">{fmtDate(entry.date, true)}</td>
                          <td className="py-2 pr-3 text-muted">
                            {entry.sets.map((set) => [set.weight, set.reps].filter(Boolean).join("×")).join(", ")}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums text-ink">{entry.topWeight ? fmtNumber(entry.topWeight) : "—"}</td>
                          <td className="py-2 pr-3 text-right tabular-nums text-ink">{entry.bestE1rm ? fmtNumber(entry.bestE1rm) : "—"}</td>
                          <td className="py-2 pr-3 text-right tabular-nums text-ink">{entry.rpe ?? "—"}</td>
                          <td className="py-2 text-muted">{SOURCE_LABELS[entry.source]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
