import { supabase } from "./supabaseClient";
import { makeKey } from "./setLogging";

export type ClassType = "small_group" | "bootcamp" | "other";

export const CLASS_TYPE_LABELS: Record<ClassType, string> = {
  small_group: "Small group",
  bootcamp: "Bootcamp",
  other: "Other class",
};

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type BlockFormat = "sets" | "circuit" | "intervals" | "emom" | "amrap";

export const FORMAT_LABELS: Record<BlockFormat, string> = {
  sets: "Straight sets / superset",
  circuit: "Circuit (stations)",
  intervals: "Intervals (work / rest)",
  emom: "EMOM",
  amrap: "AMRAP",
};

export type ClassExercise = {
  key: string;
  name: string;
  prescription: string; // "3 x 10", "12 reps", "40s"
  notes: string;
  easier: string;
  harder: string;
  imageUrl?: string;
};

export type ClassBlock = {
  key: string;
  name: string;
  format: BlockFormat;
  rounds: number;
  work: number; // seconds on, for circuits / intervals
  rest: number; // seconds off between exercises
  roundRest: number; // seconds between rounds
  minutes: number; // for EMOM / AMRAP
  notes: string;
  exercises: ClassExercise[];
};

export type ClassGroup = {
  id: string;
  name: string;
  class_type: ClassType;
  days: number[];
  start_time: string;
  location: string;
  notes: string;
  archived: boolean;
  created_at: string;
};

export type ClassSession = {
  id: string;
  group_id: string;
  session_date: string; // YYYY-MM-DD
  title: string;
  focus: string;
  notes: string;
  blocks: ClassBlock[];
  attendee_ids: string[];
  status: "planned" | "done";
  updated_at: string;
};

// ---------- Builders ----------

export function newExercise(name = ""): ClassExercise {
  return { key: makeKey(), name, prescription: "", notes: "", easier: "", harder: "" };
}

export function newBlock(format: BlockFormat = "sets", name = ""): ClassBlock {
  return {
    key: makeKey(),
    name,
    format,
    rounds: format === "sets" ? 3 : format === "circuit" ? 3 : format === "intervals" ? 4 : 1,
    work: format === "circuit" || format === "intervals" ? 40 : 0,
    rest: format === "circuit" || format === "intervals" ? 20 : 0,
    roundRest: format === "circuit" ? 60 : 0,
    minutes: format === "emom" ? 10 : format === "amrap" ? 12 : 0,
    notes: "",
    exercises: [],
  };
}

function withExercises(block: ClassBlock, names: [string, string][]): ClassBlock {
  return {
    ...block,
    exercises: names.map(([name, prescription]) => ({ ...newExercise(name), prescription })),
  };
}

// A sensible starting point for each kind of class; everything is editable.
export function starterBlocks(type: ClassType): ClassBlock[] {
  if (type === "bootcamp") {
    return [
      withExercises({ ...newBlock("intervals", "Warm-up"), rounds: 2, work: 30, rest: 10 }, [
        ["Jumping Jacks", "30s"],
        ["Bodyweight Squat", "30s"],
        ["Inchworm", "30s"],
      ]),
      withExercises(newBlock("circuit", "Main circuit"), [
        ["Kettlebell Swing", "40s"],
        ["Push-up", "40s"],
        ["Goblet Squat", "40s"],
        ["Mountain Climbers", "40s"],
        ["Dumbbell Row", "40s"],
        ["Plank", "40s"],
      ]),
      withExercises(newBlock("amrap", "Finisher"), [
        ["Burpee", "5 reps"],
        ["Walking Lunge", "10 reps"],
      ]),
    ];
  }

  if (type === "small_group") {
    return [
      withExercises(newBlock("sets", "Warm-up"), [
        ["Glute Bridge", "2 x 10"],
        ["Bird Dog", "2 x 6 each"],
      ]),
      withExercises(newBlock("sets", "Strength A (superset)"), [
        ["Goblet Squat", "3 x 10"],
        ["Dumbbell Row", "3 x 10 each"],
      ]),
      withExercises(newBlock("sets", "Strength B (superset)"), [
        ["Romanian Deadlift", "3 x 10"],
        ["Dumbbell Bench Press", "3 x 10"],
      ]),
      withExercises(newBlock("emom", "Conditioning"), [
        ["Kettlebell Swing", "12 reps"],
        ["Plank", "30s"],
      ]),
    ];
  }

  return [newBlock("sets", "Warm-up"), newBlock("sets", "Main block")];
}

export function blockSummary(block: ClassBlock) {
  switch (block.format) {
    case "circuit":
      return `${block.rounds} rounds · ${block.work}s on / ${block.rest}s off${
        block.roundRest ? ` · ${block.roundRest}s between rounds` : ""
      }`;
    case "intervals":
      return `${block.rounds} rounds · ${block.work}s on / ${block.rest}s off`;
    case "emom":
      return `EMOM ${block.minutes} min`;
    case "amrap":
      return `AMRAP ${block.minutes} min`;
    default:
      return block.rounds ? `${block.rounds} rounds` : "";
  }
}

export function blockSeconds(block: ClassBlock) {
  const stations = Math.max(block.exercises.length, 1);
  if (block.format === "circuit" || block.format === "intervals") {
    return block.rounds * stations * (block.work + block.rest) + Math.max(block.rounds - 1, 0) * block.roundRest;
  }
  if (block.format === "emom" || block.format === "amrap") return block.minutes * 60;
  return 0;
}

// ---------- Dates ----------

export function isoDate(date: Date) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

export function mondayOf(date = new Date()) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

// The class dates in the week starting on `monday`, from its weekdays.
export function datesInWeek(days: number[], monday: Date) {
  return [...days]
    .sort((a, b) => a - b)
    .map((day) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + day);
      return isoDate(date);
    });
}

export function formatClassDate(value: string, options: Intl.DateTimeFormatOptions = {}) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...options,
  });
}

export function scheduleLabel(group: Pick<ClassGroup, "days" | "start_time">) {
  const days = [...group.days].sort((a, b) => a - b).map((day) => WEEKDAYS[day]).join(" & ");
  return [days || "No days set", group.start_time].filter(Boolean).join(" · ");
}

// ---------- Database ----------

function normalizeSession(row: Record<string, unknown>): ClassSession {
  return {
    id: String(row.id),
    group_id: String(row.group_id),
    session_date: String(row.session_date),
    title: String(row.title || ""),
    focus: String(row.focus || ""),
    notes: String(row.notes || ""),
    blocks: Array.isArray(row.blocks) ? (row.blocks as ClassBlock[]) : [],
    attendee_ids: Array.isArray(row.attendee_ids) ? (row.attendee_ids as string[]) : [],
    status: row.status === "done" ? "done" : "planned",
    updated_at: String(row.updated_at || ""),
  };
}

export const MIGRATION_HINT =
  "Classes need the latest Supabase migration (clients without app + classes). Run it in the SQL editor, then reload.";

export function friendlyError(message: string) {
  return /class_|relation .* does not exist|schema cache/i.test(message) ? MIGRATION_HINT : message;
}

export async function loadGroups() {
  const { data, error } = await supabase
    .from("class_groups")
    .select("*")
    .eq("archived", false)
    .order("created_at", { ascending: true });
  return { groups: (data || []) as ClassGroup[], error: error ? friendlyError(error.message) : "" };
}

export async function loadSessionsBetween(from: string, to: string) {
  const { data, error } = await supabase
    .from("class_sessions")
    .select("*")
    .gte("session_date", from)
    .lte("session_date", to)
    .order("session_date", { ascending: true });
  return {
    sessions: ((data || []) as Record<string, unknown>[]).map(normalizeSession),
    error: error ? friendlyError(error.message) : "",
  };
}

export async function loadGroupSessions(groupId: string, limit = 40) {
  const { data, error } = await supabase
    .from("class_sessions")
    .select("*")
    .eq("group_id", groupId)
    .order("session_date", { ascending: false })
    .limit(limit);
  return {
    sessions: ((data || []) as Record<string, unknown>[]).map(normalizeSession),
    error: error ? friendlyError(error.message) : "",
  };
}

export async function loadClassSession(sessionId: string) {
  const { data, error } = await supabase.from("class_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (error || !data) return { session: null, error: error ? friendlyError(error.message) : "Class not found." };
  return { session: normalizeSession(data as Record<string, unknown>), error: "" };
}

export async function saveGroup(group: Partial<ClassGroup> & { name: string }) {
  const payload = {
    name: group.name.trim(),
    class_type: group.class_type || "small_group",
    days: group.days || [],
    start_time: group.start_time || "",
    location: group.location || "",
    notes: group.notes || "",
    archived: group.archived || false,
  };
  const query = group.id
    ? supabase.from("class_groups").update(payload).eq("id", group.id).select("*").single()
    : supabase.from("class_groups").insert(payload).select("*").single();
  const { data, error } = await query;
  return { group: (data || null) as ClassGroup | null, error: error ? friendlyError(error.message) : "" };
}

export async function createClassSession(group: ClassGroup, sessionDate: string, copyFrom?: ClassSession | null) {
  const blocks = copyFrom
    ? copyFrom.blocks.map((block) => ({
        ...block,
        key: makeKey(),
        exercises: block.exercises.map((exercise) => ({ ...exercise, key: makeKey() })),
      }))
    : starterBlocks(group.class_type);

  const { data, error } = await supabase
    .from("class_sessions")
    .insert({
      group_id: group.id,
      session_date: sessionDate,
      title: copyFrom?.title || "",
      focus: copyFrom?.focus || "",
      notes: "",
      blocks,
      attendee_ids: [],
      status: "planned",
    })
    .select("*")
    .single();

  return {
    session: data ? normalizeSession(data as Record<string, unknown>) : null,
    error: error ? friendlyError(error.message) : "",
  };
}

export async function saveClassSession(session: ClassSession) {
  const { error } = await supabase
    .from("class_sessions")
    .update({
      session_date: session.session_date,
      title: session.title,
      focus: session.focus,
      notes: session.notes,
      blocks: session.blocks,
      attendee_ids: session.attendee_ids,
      status: session.status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.id);
  return error ? friendlyError(error.message) : "";
}

export async function deleteClassSession(sessionId: string) {
  const { error } = await supabase.from("class_sessions").delete().eq("id", sessionId);
  return error ? friendlyError(error.message) : "";
}

export async function loadMembers(groupId: string) {
  const { data, error } = await supabase
    .from("class_group_members")
    .select("client_user_id")
    .eq("group_id", groupId);
  return {
    memberIds: ((data || []) as { client_user_id: string }[]).map((row) => row.client_user_id),
    error: error ? friendlyError(error.message) : "",
  };
}

export async function setMembers(groupId: string, add: string[], remove: string[]) {
  if (add.length) {
    const { error } = await supabase
      .from("class_group_members")
      .upsert(add.map((client_user_id) => ({ group_id: groupId, client_user_id })));
    if (error) return friendlyError(error.message);
  }
  if (remove.length) {
    const { error } = await supabase
      .from("class_group_members")
      .delete()
      .eq("group_id", groupId)
      .in("client_user_id", remove);
    if (error) return friendlyError(error.message);
  }
  return "";
}

export type ClientOption = { id: string; name: string; noApp: boolean };

export async function loadClientOptions() {
  const { data } = await supabase.from("profiles").select("*").eq("role", "client").order("full_name");
  return ((data || []) as { id: string; full_name?: string; app_access?: string }[]).map((row) => ({
    id: row.id,
    name: row.full_name || "Unnamed client",
    noApp: row.app_access === "none",
  }));
}
