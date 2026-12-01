import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  CircleDot,
  EyeOff,
  Lock,
  Play,
  Search,
  Unlock,
} from "lucide-react";
import TrainerLayout from "../components/TrainerLayout";
import PageHeader from "../components/ui/PageHeader";
import { btnGhost, btnPrimary, card } from "../components/ui/styles";
import { supabase } from "../lib/supabaseClient";
import { startOfWeek } from "../lib/sessions";
import {
  COACHING_LABELS,
  asCoachingType,
  saveCoachingType,
  type CoachingType,
} from "../lib/coaching";

type Profile = {
  id: string;
  full_name: string | null;
  client_id: string | null;
  avatar_url?: string | null;
  coaching_type?: string | null;
  app_access?: string | null;
};

type Plan = {
  id: string;
  client_user_id: string;
  name: string;
  planned_weeks: number | null;
  created_at: string;
};

type WeekRow = {
  id: string;
  client_user_id: string;
  plan_id: string | null;
  week_number: number;
  status: string;
  client_plan_workouts: {
    id: string;
    title: string;
    workout_order: number;
    client_plan_exercises: { id: string }[] | null;
  }[] | null;
};

type WorkoutState = "done" | "started" | "todo";

type BoardWorkout = {
  id: string;
  title: string;
  exerciseCount: number;
  state: WorkoutState;
};

type BoardWeek = {
  id: string;
  number: number;
  locked: boolean;
  workouts: BoardWorkout[];
};

type Readiness = "ready" | "this_week" | "needs" | "no_plan";

type BoardClient = {
  id: string;
  name: string;
  clientCode: string;
  coachingType: CoachingType;
  noApp: boolean;
  plan: Plan | null;
  totalWeeks: number;
  current: BoardWeek | null;
  next: BoardWeek | null;
  readiness: Readiness;
  lastTrained: string | null;
  sessionsThisWeek: number;
  painRecently: boolean;
};

const READINESS: Record<Readiness, { label: string; className: string }> = {
  ready: { label: "Next week ready", className: "bg-emerald-50 text-emerald-700" },
  this_week: { label: "Needs next week", className: "bg-amber-50 text-amber-800" },
  needs: { label: "Needs programming", className: "bg-red-50 text-red-700" },
  no_plan: { label: "No plan", className: "bg-canvas text-muted" },
};

type Filter = "all" | "todo" | "in_person" | "online";

function initials(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "C"
  );
}

function daysAgo(value: string | null) {
  if (!value) return "Not yet";
  const days = Math.floor((Date.now() - new Date(value).getTime()) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

function latest(...values: (string | null | undefined)[]) {
  return (
    values
      .filter(Boolean)
      .sort((a, b) => new Date(b as string).getTime() - new Date(a as string).getTime())[0] || null
  );
}

export default function TrainerProgramming() {
  const [clients, setClients] = useState<BoardClient[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setIsLoading(true);
    setError("");

    const weekStart = startOfWeek();
    const fortnightAgo = new Date(Date.now() - 14 * 86400000).toISOString();

    const [profiles, plans, weeks, submissions, drafts, sessions, personal] = await Promise.all([
      supabase.from("profiles").select("*").eq("role", "client").order("full_name"),
      supabase
        .from("training_plans")
        .select("id, client_user_id, name, planned_weeks, created_at")
        .eq("status", "active"),
      supabase
        .from("client_plan_weeks")
        .select(
          "id, client_user_id, plan_id, week_number, status, client_plan_workouts(id, title, workout_order, client_plan_exercises(id))"
        ),
      supabase
        .from("workout_submissions")
        .select("client_user_id, workout_id, submitted_at, pain_reported")
        .order("submitted_at", { ascending: false })
        .limit(5000),
      supabase.from("workout_drafts").select("client_user_id, workout_id"),
      supabase
        .from("client_historical_workouts")
        .select("client_user_id, workout_date, status")
        .eq("source", "session")
        .gte("workout_date", fortnightAgo.slice(0, 10)),
      supabase
        .from("personal_workout_logs")
        .select("client_user_id, logged_at")
        .gte("logged_at", fortnightAgo),
    ]);

    const fatal = [profiles, weeks].find((result) => result.error);
    if (fatal?.error) {
      setError("Could not load clients: " + fatal.error.message);
      setIsLoading(false);
      return;
    }

    const submissionRows = (submissions.data || []) as {
      client_user_id: string;
      workout_id: string | null;
      submitted_at: string;
      pain_reported: boolean | null;
    }[];
    const done = new Set(submissionRows.filter((row) => row.workout_id).map((row) => row.workout_id as string));
    const started = new Set(
      ((drafts.data || []) as { workout_id: string | null }[])
        .map((row) => row.workout_id)
        .filter(Boolean) as string[]
    );

    const plansByClient = new Map<string, Plan>();
    ((plans.data || []) as Plan[])
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .forEach((plan) => plansByClient.set(plan.client_user_id, plan)); // newest wins

    const weeksByClient = new Map<string, WeekRow[]>();
    ((weeks.data || []) as WeekRow[]).forEach((week) => {
      const list = weeksByClient.get(week.client_user_id) || [];
      list.push(week);
      weeksByClient.set(week.client_user_id, list);
    });

    const board = ((profiles.data || []) as Profile[]).map((profile): BoardClient => {
      const plan = plansByClient.get(profile.id) || null;
      const allWeeks = weeksByClient.get(profile.id) || [];
      const planWeeks = plan ? allWeeks.filter((week) => week.plan_id === plan.id) : [];
      const clientWeeks = (planWeeks.length ? planWeeks : allWeeks)
        .map(
          (week): BoardWeek => ({
            id: week.id,
            number: week.week_number,
            locked: week.status === "locked",
            workouts: [...(week.client_plan_workouts || [])]
              .sort((a, b) => a.workout_order - b.workout_order)
              .map((workout) => ({
                id: workout.id,
                title: workout.title,
                exerciseCount: workout.client_plan_exercises?.length || 0,
                state: done.has(workout.id) ? "done" : started.has(workout.id) ? "started" : "todo",
              })),
          })
        )
        .filter((week) => week.workouts.length > 0)
        .sort((a, b) => a.number - b.number);

      const currentIndex = clientWeeks.findIndex((week) =>
        week.workouts.some((workout) => workout.state !== "done")
      );
      const current =
        currentIndex >= 0 ? clientWeeks[currentIndex] : clientWeeks[clientWeeks.length - 1] || null;
      const next = currentIndex >= 0 ? clientWeeks[currentIndex + 1] || null : null;

      let readiness: Readiness = "no_plan";
      if (clientWeeks.length > 0 || plan) {
        if (currentIndex < 0) readiness = "needs";
        else readiness = next ? "ready" : "this_week";
      }

      const own = submissionRows.filter((row) => row.client_user_id === profile.id);
      const sessionRows = ((sessions.data || []) as { client_user_id: string; workout_date: string; status: string }[])
        .filter((row) => row.client_user_id === profile.id && row.status !== "draft");
      const personalRows = ((personal.data || []) as { client_user_id: string; logged_at: string }[])
        .filter((row) => row.client_user_id === profile.id);

      const thisWeek = (value: string) => new Date(value).getTime() >= weekStart.getTime();

      return {
        id: profile.id,
        name: profile.full_name || "Unnamed client",
        clientCode: profile.client_id || "",
        coachingType: asCoachingType(profile.coaching_type),
        noApp: profile.app_access === "none",
        plan,
        totalWeeks: Math.max(plan?.planned_weeks || 0, clientWeeks[clientWeeks.length - 1]?.number || 0),
        current,
        next,
        readiness,
        lastTrained: latest(own[0]?.submitted_at, sessionRows[0]?.workout_date, personalRows[0]?.logged_at),
        sessionsThisWeek:
          own.filter((row) => thisWeek(row.submitted_at)).length +
          sessionRows.filter((row) => thisWeek(row.workout_date)).length +
          personalRows.filter((row) => thisWeek(row.logged_at)).length,
        painRecently: own.some(
          (row) => row.pain_reported && new Date(row.submitted_at).toISOString() >= fortnightAgo
        ),
      };
    });

    const order: Record<Readiness, number> = { needs: 0, this_week: 1, no_plan: 2, ready: 3 };
    board.sort((a, b) => order[a.readiness] - order[b.readiness] || a.name.localeCompare(b.name));

    setClients(board);
    setIsLoading(false);
  }

  async function toggleCoaching(client: BoardClient) {
    const nextType: CoachingType = client.coachingType === "online" ? "in_person" : "online";
    const explain =
      nextType === "in_person"
        ? "Programmed workouts will be hidden from them until you complete each one in a session."
        : "All unlocked programmed workouts will show in their app straight away.";
    if (!window.confirm(`Switch ${client.name} to ${COACHING_LABELS[nextType]}?\n\n${explain}`)) return;

    setBusyId(client.id);
    const saveError = await saveCoachingType(client.id, nextType);
    setBusyId("");

    if (saveError) {
      setError(saveError);
      return;
    }
    setClients((current) =>
      current.map((item) => (item.id === client.id ? { ...item, coachingType: nextType } : item))
    );
    setMessage(`${client.name} is now ${COACHING_LABELS[nextType].toLowerCase()}.`);
  }

  async function unlockWeek(client: BoardClient, week: BoardWeek) {
    setBusyId(client.id);
    const { error: updateError } = await supabase
      .from("client_plan_weeks")
      .update({ status: "unlocked" })
      .eq("id", week.id);
    setBusyId("");

    if (updateError) {
      setError(updateError.message);
      return;
    }
    setMessage(`Week ${week.number} unlocked for ${client.name}.`);
    load();
  }

  const counts = useMemo(
    () => ({
      ready: clients.filter((client) => client.readiness === "ready").length,
      todo: clients.filter((client) => client.readiness === "needs" || client.readiness === "this_week").length,
      inPerson: clients.filter((client) => client.coachingType === "in_person").length,
      online: clients.filter((client) => client.coachingType === "online").length,
    }),
    [clients]
  );

  const visible = clients.filter((client) => {
    if (query && !`${client.name} ${client.clientCode}`.toLowerCase().includes(query.toLowerCase())) return false;
    if (filter === "todo") return client.readiness === "needs" || client.readiness === "this_week";
    if (filter === "in_person") return client.coachingType === "in_person";
    if (filter === "online") return client.coachingType === "online";
    return true;
  });

  const weekStart = startOfWeek();
  const nextWeekStart = new Date(weekStart.getTime() + 7 * 86400000);
  const nextWeekEnd = new Date(nextWeekStart.getTime() + 6 * 86400000);
  const fmt = (date: Date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const withPlan = clients.filter((client) => client.readiness !== "no_plan").length;

  return (
    <TrainerLayout>
      <PageHeader
        eyebrow={`Week ahead: ${fmt(nextWeekStart)} – ${fmt(nextWeekEnd)}`}
        title="Weekly programming"
        description="Every client in one place. Work down the list, program the week ahead, and run in-person sessions from here."
        actions={
          <Link to="/create-program" className={btnPrimary}>
            Open program builder
          </Link>
        }
      />

      <section className={`${card} mb-4 p-4 sm:p-5`}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-sm text-muted">Ready for next week</p>
            <p className="font-display text-3xl font-bold text-ink">
              {counts.ready}
              <span className="text-lg text-muted"> / {withPlan} clients</span>
            </p>
          </div>
          <p className="text-sm text-muted">
            {counts.inPerson} in person · {counts.online} online
          </p>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-canvas" aria-hidden="true">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${withPlan ? (counts.ready / withPlan) * 100 : 0}%` }}
          />
        </div>
      </section>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {(
            [
              ["all", `All (${clients.length})`],
              ["todo", `To program (${counts.todo})`],
              ["in_person", `In person (${counts.inPerson})`],
              ["online", `Online (${counts.online})`],
            ] as [Filter, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={`h-9 rounded-full px-3.5 text-sm font-semibold transition ${
                filter === value ? "bg-ink text-white" : "border border-line bg-white text-ink hover:bg-canvas"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="relative sm:ml-auto sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search clients"
            className="h-10 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-sm outline-none focus:border-accent/50"
          />
        </label>
      </div>

      {message && (
        <p className="mb-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{message}</p>
      )}
      {error && (
        <p className="mb-4 rounded-2xl border border-red-100 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>
      )}

      {isLoading ? (
        <p className={`${card} p-6 text-sm font-semibold text-muted`}>Loading clients...</p>
      ) : visible.length === 0 ? (
        <p className={`${card} p-6 text-sm text-muted`}>No clients match this filter.</p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {visible.map((client) => (
            <ClientCard
              key={client.id}
              client={client}
              busy={busyId === client.id}
              onToggleCoaching={() => toggleCoaching(client)}
              onUnlock={(week) => unlockWeek(client, week)}
            />
          ))}
        </div>
      )}
    </TrainerLayout>
  );
}

function ClientCard({
  client,
  busy,
  onToggleCoaching,
  onUnlock,
}: {
  client: BoardClient;
  busy: boolean;
  onToggleCoaching: () => void;
  onUnlock: (week: BoardWeek) => void;
}) {
  const inPerson = client.coachingType === "in_person";
  const badge = READINESS[client.readiness];
  const programHref = `/create-program?client=${client.id}${client.plan ? `&plan=${client.plan.id}` : ""}`;

  return (
    <article className={`${card} flex flex-col p-4 sm:p-5`}>
      <header className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft font-bold text-accent">
          {initials(client.name)}
        </div>
        <div className="min-w-0 flex-1">
          <Link to={`/clients/${client.id}`} className="block truncate font-display text-lg font-bold text-ink hover:text-accent">
            {client.name}
          </Link>
          <p className="truncate text-sm text-muted">
            {client.plan ? client.plan.name : "No active plan"}
            {client.current ? ` · Week ${client.current.number}${client.totalWeeks ? ` of ${client.totalWeeks}` : ""}` : ""}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${badge.className}`}>{badge.label}</span>
      </header>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={onToggleCoaching}
          disabled={busy}
          title="Switch between online and in-person"
          className={`rounded-full px-2.5 py-1 font-bold transition hover:opacity-80 ${
            inPerson ? "bg-amber-50 text-amber-800" : "bg-accent-soft text-accent"
          }`}
        >
          {COACHING_LABELS[client.coachingType]} ⇄
        </button>
        {client.noApp && (
          <span className="rounded-full bg-canvas px-2.5 py-1 font-bold text-muted ring-1 ring-line">No app</span>
        )}
        <span className="text-muted">Last trained: <b className="text-ink">{daysAgo(client.lastTrained)}</b></span>
        <span className="text-muted">This week: <b className="text-ink">{client.sessionsThisWeek}</b></span>
        {client.painRecently && (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 font-bold text-red-700">
            <AlertTriangle className="h-3.5 w-3.5" /> Pain reported
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <WeekColumn
          label="Current week"
          week={client.current}
          clientId={client.id}
          inPerson={inPerson}
          busy={busy}
          onUnlock={onUnlock}
        />
        <WeekColumn
          label="Next week"
          week={client.next}
          clientId={client.id}
          inPerson={inPerson}
          busy={busy}
          onUnlock={onUnlock}
          emptyText="Not programmed yet"
        />
      </div>

      <footer className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        <Link to={programHref} className={client.readiness === "ready" ? btnGhost : btnPrimary}>
          Program next week
        </Link>
        <Link to={`/clients/${client.id}?tab=progression`} className={btnGhost}>
          Progression
        </Link>
        <Link to={`/clients/${client.id}`} className={btnGhost}>
          Details
        </Link>
      </footer>
    </article>
  );
}

function WeekColumn({
  label,
  week,
  clientId,
  inPerson,
  busy,
  onUnlock,
  emptyText = "Nothing programmed",
}: {
  label: string;
  week: BoardWeek | null;
  clientId: string;
  inPerson: boolean;
  busy: boolean;
  onUnlock: (week: BoardWeek) => void;
  emptyText?: string;
}) {
  if (!week) {
    return (
      <div className="rounded-2xl border border-dashed border-line p-3">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
        <p className="mt-2 text-sm text-muted">{emptyText}</p>
      </div>
    );
  }

  const doneCount = week.workouts.filter((workout) => workout.state === "done").length;

  return (
    <div className="rounded-2xl bg-canvas p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">
          {label} · Wk {week.number}
        </p>
        <span className="text-xs font-semibold text-muted">
          {doneCount}/{week.workouts.length}
        </span>
      </div>

      {week.locked && !inPerson && (
        <button
          type="button"
          onClick={() => onUnlock(week)}
          disabled={busy}
          className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-50"
        >
          <Lock className="h-3 w-3" /> Locked · <Unlock className="h-3 w-3" /> Unlock
        </button>
      )}

      <ul className="mt-2 space-y-1.5">
        {week.workouts.map((workout) => (
          <li key={workout.id} className="flex items-center gap-2 rounded-xl bg-white px-2.5 py-2">
            {workout.state === "done" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Done" />
            ) : workout.state === "started" ? (
              <CircleDot className="h-4 w-4 shrink-0 text-accent" aria-label="In progress" />
            ) : inPerson ? (
              <EyeOff className="h-4 w-4 shrink-0 text-amber-700" aria-label="Hidden until session" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-muted" aria-label="To do" />
            )}
            <Link
              to={`/edit-workout/${workout.id}`}
              className="min-w-0 flex-1 truncate text-sm font-semibold text-ink hover:text-accent"
              title="Edit workout"
            >
              {workout.title}
            </Link>
            <span className="shrink-0 text-xs text-muted">{workout.exerciseCount} ex</span>
            {workout.state !== "done" && (
              <Link
                to={`/clients/${clientId}/run/${workout.id}`}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2 py-1 text-xs font-bold text-white hover:bg-accent-dark"
                title={inPerson ? "Run in-person session" : "Log this workout with them"}
              >
                <Play className="h-3 w-3" /> {inPerson ? "Run" : "Log"}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
