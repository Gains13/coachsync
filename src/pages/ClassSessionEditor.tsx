import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardCopy,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import TrainerLayout from "../components/TrainerLayout";
import PageHeader from "../components/ui/PageHeader";
import ExerciseImage from "../components/ExerciseImage";
import ExercisePicker from "../components/ExercisePicker";
import ClassRunner from "../components/ClassRunner";
import { btnGhost, btnPrimary, card } from "../components/ui/styles";
import { supabase } from "../lib/supabaseClient";
import {
  CLASS_TYPE_LABELS,
  FORMAT_LABELS,
  blockSummary,
  deleteClassSession,
  formatClassDate,
  loadClassSession,
  loadClientOptions,
  loadMembers,
  newBlock,
  newExercise,
  saveClassSession,
  type BlockFormat,
  type ClassBlock,
  type ClassExercise,
  type ClassGroup,
  type ClassSession,
  type ClientOption,
} from "../lib/classes";

type SaveState = "saved" | "saving" | "unsaved" | "error";

function move<T>(list: T[], index: number, direction: -1 | 1) {
  const target = index + direction;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function sessionAsText(group: ClassGroup | null, session: ClassSession) {
  const lines = [
    `${group?.name || "Class"} · ${formatClassDate(session.session_date)}`,
    session.title || session.focus ? [session.title, session.focus].filter(Boolean).join(" — ") : "",
    "",
  ];
  session.blocks.forEach((block) => {
    lines.push(`${block.name || FORMAT_LABELS[block.format]}${blockSummary(block) ? ` (${blockSummary(block)})` : ""}`);
    block.exercises.forEach((exercise, index) => {
      const scale = [exercise.easier && `easier: ${exercise.easier}`, exercise.harder && `harder: ${exercise.harder}`]
        .filter(Boolean)
        .join("; ");
      lines.push(
        `  ${index + 1}. ${exercise.name}${exercise.prescription ? ` — ${exercise.prescription}` : ""}${scale ? ` (${scale})` : ""}`
      );
    });
    if (block.notes) lines.push(`  ${block.notes}`);
    lines.push("");
  });
  return lines.filter((line, index, all) => !(line === "" && all[index - 1] === "")).join("\n").trim();
}

export default function ClassSessionEditor() {
  const { sessionId = "" } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState<ClassSession | null>(null);
  const [group, setGroup] = useState<ClassGroup | null>(null);
  const [rosterIds, setRosterIds] = useState<string[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [error, setError] = useState("");
  const [pickerFor, setPickerFor] = useState<string | null>(null); // block key
  const [running, setRunning] = useState(false);
  const [guestQuery, setGuestQuery] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    (async () => {
      const { session: loadedSession, error: loadError } = await loadClassSession(sessionId);
      if (!loadedSession) {
        setError(loadError);
        return;
      }
      const [groupResult, members, clientList] = await Promise.all([
        supabase.from("class_groups").select("*").eq("id", loadedSession.group_id).maybeSingle(),
        loadMembers(loadedSession.group_id),
        loadClientOptions(),
      ]);
      setGroup((groupResult.data || null) as ClassGroup | null);
      setRosterIds(members.memberIds);
      setClients(clientList);
      setSession(loadedSession);
    })();
  }, [sessionId]);

  // Autosave shortly after each change.
  useEffect(() => {
    if (!session || saveState !== "unsaved") return;
    const timer = window.setTimeout(async () => {
      setSaveState("saving");
      const saveError = await saveClassSession(session);
      setSaveState(saveError ? "error" : "saved");
      setError(saveError);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [session, saveState]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (saveState === "unsaved" || saveState === "saving") event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  const recentNames = useMemo(
    () =>
      Array.from(
        new Set((session?.blocks || []).flatMap((block) => block.exercises.map((exercise) => exercise.name)).filter(Boolean))
      ),
    [session]
  );

  function update(change: Partial<ClassSession>) {
    setSession((current) => (current ? { ...current, ...change } : current));
    setSaveState("unsaved");
  }

  function updateBlock(key: string, change: Partial<ClassBlock>) {
    if (!session) return;
    update({ blocks: session.blocks.map((block) => (block.key === key ? { ...block, ...change } : block)) });
  }

  function updateExercise(blockKey: string, exerciseKey: string, change: Partial<ClassExercise>) {
    const block = session?.blocks.find((item) => item.key === blockKey);
    if (!block) return;
    updateBlock(blockKey, {
      exercises: block.exercises.map((exercise) => (exercise.key === exerciseKey ? { ...exercise, ...change } : exercise)),
    });
  }

  function addExercises(blockKey: string, names: string[]) {
    const block = session?.blocks.find((item) => item.key === blockKey);
    if (!block) return;
    const defaultPrescription =
      block.format === "circuit" || block.format === "intervals" ? `${block.work}s` : block.format === "sets" ? "3 x 10" : "";
    updateBlock(blockKey, {
      exercises: [...block.exercises, ...names.map((name) => ({ ...newExercise(name), prescription: defaultPrescription }))],
    });
    setPickerFor(null);
  }

  function toggleAttendee(id: string) {
    if (!session) return;
    const ids = session.attendee_ids.includes(id)
      ? session.attendee_ids.filter((value) => value !== id)
      : [...session.attendee_ids, id];
    update({ attendee_ids: ids });
  }

  async function remove() {
    if (!session || !window.confirm("Delete this class session? This can't be undone.")) return;
    const deleteError = await deleteClassSession(session.id);
    if (deleteError) setError(deleteError);
    else navigate("/classes");
  }

  async function copyText() {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(sessionAsText(group, session));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy to the clipboard.");
    }
  }

  if (!session) {
    return (
      <TrainerLayout>
        <PageHeader backTo="/classes" backLabel="Classes" title="Class" />
        <p className={`${card} p-6 text-sm font-semibold ${error ? "text-red-700" : "text-muted"}`}>{error || "Loading..."}</p>
      </TrainerLayout>
    );
  }

  const names = new Map(clients.map((client) => [client.id, client]));
  const roster = rosterIds.map((id) => names.get(id)).filter(Boolean) as ClientOption[];
  const guests = session.attendee_ids.filter((id) => !rosterIds.includes(id)).map((id) => names.get(id)).filter(Boolean) as ClientOption[];
  const guestMatches = guestQuery.trim()
    ? clients
        .filter((client) => !rosterIds.includes(client.id) && !session.attendee_ids.includes(client.id))
        .filter((client) => client.name.toLowerCase().includes(guestQuery.toLowerCase()))
        .slice(0, 6)
    : [];
  const input =
    "h-10 w-full min-w-0 rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-accent/40";
  const numberInput = `${input} text-center`;

  return (
    <TrainerLayout>
      <PageHeader
        backTo="/classes"
        backLabel="Classes"
        eyebrow={group ? `${group.name} · ${CLASS_TYPE_LABELS[group.class_type]}` : "Class"}
        title={formatClassDate(session.session_date, { weekday: "long" })}
        actions={
          <>
            <span
              className={`self-center text-xs font-semibold ${
                saveState === "error" ? "text-red-700" : saveState === "saved" ? "text-muted" : "text-accent"
              }`}
              aria-live="polite"
            >
              {saveState === "saved" ? "All changes saved" : saveState === "error" ? "Not saved" : "Saving..."}
            </span>
            <button type="button" onClick={copyText} className={btnGhost}>
              <ClipboardCopy className="h-4 w-4" /> {copied ? "Copied" : "Copy as text"}
            </button>
            <button type="button" onClick={() => setRunning(true)} className={btnPrimary} disabled={!session.blocks.length}>
              <Play className="h-4 w-4 fill-current" /> Run class
            </button>
          </>
        }
      />

      {error && <p className="mb-4 rounded-2xl border border-red-100 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}

      <section className={`${card} mb-4 grid gap-3 p-4 sm:grid-cols-[1fr_1fr_auto] sm:p-5`}>
        <label>
          <span className="mb-1.5 block text-sm font-bold text-ink/80">Title</span>
          <input value={session.title} onChange={(event) => update({ title: event.target.value })} placeholder="e.g. Full body strength" className={input} />
        </label>
        <label>
          <span className="mb-1.5 block text-sm font-bold text-ink/80">Focus / coaching notes</span>
          <input value={session.focus} onChange={(event) => update({ focus: event.target.value })} placeholder="e.g. Hinge pattern, brace on swings" className={input} />
        </label>
        <label>
          <span className="mb-1.5 block text-sm font-bold text-ink/80">Date</span>
          <input type="date" value={session.session_date} onChange={(event) => event.target.value && update({ session_date: event.target.value })} className={input} />
        </label>
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          {session.blocks.map((block, blockIndex) => {
            const timed = block.format === "circuit" || block.format === "intervals";
            const clock = block.format === "emom" || block.format === "amrap";
            return (
              <section key={block.key} className={`${card} p-4 sm:p-5`}>
                <div className="flex flex-wrap items-start gap-2">
                  <input
                    value={block.name}
                    onChange={(event) => updateBlock(block.key, { name: event.target.value })}
                    placeholder="Block name"
                    className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 font-display text-lg font-bold text-ink outline-none focus:border-accent/40"
                  />
                  <select
                    value={block.format}
                    onChange={(event) => {
                      const format = event.target.value as BlockFormat;
                      const defaults = newBlock(format);
                      updateBlock(block.key, {
                        format,
                        rounds: defaults.rounds,
                        work: defaults.work,
                        rest: defaults.rest,
                        roundRest: defaults.roundRest,
                        minutes: defaults.minutes,
                      });
                    }}
                    className="h-10 rounded-xl border border-line bg-white px-2 text-sm font-semibold text-ink"
                    aria-label="Block format"
                  >
                    {(Object.keys(FORMAT_LABELS) as BlockFormat[]).map((format) => (
                      <option key={format} value={format}>
                        {FORMAT_LABELS[format]}
                      </option>
                    ))}
                  </select>
                  <div className="flex">
                    <button type="button" onClick={() => update({ blocks: move(session.blocks, blockIndex, -1) })} disabled={blockIndex === 0} aria-label="Move block up" className="rounded-lg p-2 text-muted hover:bg-canvas disabled:opacity-30">
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => update({ blocks: move(session.blocks, blockIndex, 1) })} disabled={blockIndex === session.blocks.length - 1} aria-label="Move block down" className="rounded-lg p-2 text-muted hover:bg-canvas disabled:opacity-30">
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => window.confirm(`Remove "${block.name || "this block"}"?`) && update({ blocks: session.blocks.filter((item) => item.key !== block.key) })}
                      aria-label="Remove block"
                      className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {!clock && (
                    <label>
                      <span className="mb-1 block text-xs font-semibold text-muted">Rounds</span>
                      <input type="number" min={1} max={20} value={block.rounds} onChange={(event) => updateBlock(block.key, { rounds: Math.max(1, Number(event.target.value) || 1) })} className={numberInput} />
                    </label>
                  )}
                  {timed && (
                    <>
                      <label>
                        <span className="mb-1 block text-xs font-semibold text-muted">Work (sec)</span>
                        <input type="number" min={5} step={5} value={block.work} onChange={(event) => updateBlock(block.key, { work: Math.max(5, Number(event.target.value) || 0) })} className={numberInput} />
                      </label>
                      <label>
                        <span className="mb-1 block text-xs font-semibold text-muted">Rest (sec)</span>
                        <input type="number" min={0} step={5} value={block.rest} onChange={(event) => updateBlock(block.key, { rest: Math.max(0, Number(event.target.value) || 0) })} className={numberInput} />
                      </label>
                      <label>
                        <span className="mb-1 block text-xs font-semibold text-muted">Between rounds</span>
                        <input type="number" min={0} step={15} value={block.roundRest} onChange={(event) => updateBlock(block.key, { roundRest: Math.max(0, Number(event.target.value) || 0) })} className={numberInput} />
                      </label>
                    </>
                  )}
                  {clock && (
                    <label>
                      <span className="mb-1 block text-xs font-semibold text-muted">Minutes</span>
                      <input type="number" min={1} max={60} value={block.minutes} onChange={(event) => updateBlock(block.key, { minutes: Math.max(1, Number(event.target.value) || 1) })} className={numberInput} />
                    </label>
                  )}
                </div>

                <ul className="mt-3 space-y-2">
                  {block.exercises.map((exercise, exerciseIndex) => (
                    <li key={exercise.key} className="rounded-2xl bg-canvas p-2.5">
                      <div className="flex items-center gap-2">
                        <span className="w-5 shrink-0 text-center text-sm font-bold text-muted">{exerciseIndex + 1}</span>
                        <ExerciseImage name={exercise.name} imageUrl={exercise.imageUrl} size="sm" />
                        <input
                          value={exercise.name}
                          onChange={(event) => updateExercise(block.key, exercise.key, { name: event.target.value })}
                          placeholder="Exercise"
                          className={`${input} flex-[2]`}
                        />
                        <input
                          value={exercise.prescription}
                          onChange={(event) => updateExercise(block.key, exercise.key, { prescription: event.target.value })}
                          placeholder={timed ? "40s" : "3 x 10"}
                          aria-label="Sets, reps or time"
                          className={`${input} w-24 flex-1`}
                        />
                        <div className="flex shrink-0">
                          <button type="button" onClick={() => updateBlock(block.key, { exercises: move(block.exercises, exerciseIndex, -1) })} disabled={exerciseIndex === 0} aria-label="Move up" className="rounded-lg p-1.5 text-muted hover:bg-white disabled:opacity-30">
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => updateBlock(block.key, { exercises: block.exercises.filter((item) => item.key !== exercise.key) })} aria-label="Remove exercise" className="rounded-lg p-1.5 text-red-600 hover:bg-white">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <details className="mt-1 pl-7" open={!!(exercise.easier || exercise.harder || exercise.notes)}>
                        <summary className="cursor-pointer text-xs font-semibold text-accent">Scaling & notes</summary>
                        <div className="mt-2 grid gap-2 sm:grid-cols-3">
                          <input value={exercise.easier} onChange={(event) => updateExercise(block.key, exercise.key, { easier: event.target.value })} placeholder="Easier option" className={input} />
                          <input value={exercise.harder} onChange={(event) => updateExercise(block.key, exercise.key, { harder: event.target.value })} placeholder="Harder option" className={input} />
                          <input value={exercise.notes} onChange={(event) => updateExercise(block.key, exercise.key, { notes: event.target.value })} placeholder="Coaching cue" className={input} />
                        </div>
                      </details>
                    </li>
                  ))}
                </ul>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setPickerFor(block.key)} className="inline-flex h-9 items-center gap-1 rounded-xl bg-accent-soft px-3 text-sm font-bold text-accent hover:bg-accent/15">
                    <Plus className="h-4 w-4" /> Add exercises
                  </button>
                  <input
                    value={block.notes}
                    onChange={(event) => updateBlock(block.key, { notes: event.target.value })}
                    placeholder="Block notes (e.g. partner up, 1 per station)"
                    className="h-9 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-xs text-ink outline-none focus:border-accent/40"
                  />
                </div>
                {blockSummary(block) && <p className="mt-2 text-xs font-semibold text-muted">{blockSummary(block)}</p>}
              </section>
            );
          })}

          <div className="flex flex-wrap gap-2">
            {(Object.keys(FORMAT_LABELS) as BlockFormat[]).map((format) => (
              <button
                key={format}
                type="button"
                onClick={() => update({ blocks: [...session.blocks, newBlock(format, format === "sets" ? "Strength" : format === "amrap" ? "Finisher" : "Conditioning")] })}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-dashed border-line bg-white px-3 text-sm font-semibold text-ink hover:border-accent/40 hover:bg-accent-soft"
              >
                <Plus className="h-4 w-4" /> {FORMAT_LABELS[format]}
              </button>
            ))}
          </div>
        </div>

        <aside className="space-y-4">
          <section className={`${card} p-4`}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-ink">Attendance</h2>
              <span className="text-sm text-muted">{session.attendee_ids.length} here</span>
            </div>
            {roster.length === 0 && guests.length === 0 && (
              <p className="mt-2 text-sm text-muted">No roster yet. Add clients in the class settings, or search below.</p>
            )}
            <ul className="mt-2">
              {[...roster, ...guests].map((client) => (
                <li key={client.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-canvas">
                    <input type="checkbox" checked={session.attendee_ids.includes(client.id)} onChange={() => toggleAttendee(client.id)} className="h-5 w-5 accent-[var(--color-accent)]" />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{client.name}</span>
                    {!rosterIds.includes(client.id) && <span className="text-xs text-muted">Drop-in</span>}
                  </label>
                </li>
              ))}
            </ul>
            <label className="relative mt-2 block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input value={guestQuery} onChange={(event) => setGuestQuery(event.target.value)} placeholder="Add a drop-in" className="h-9 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-sm outline-none focus:border-accent/40" />
            </label>
            {guestMatches.length > 0 && (
              <ul className="mt-1 rounded-xl border border-line">
                {guestMatches.map((client) => (
                  <li key={client.id}>
                    <button type="button" onClick={() => { toggleAttendee(client.id); setGuestQuery(""); }} className="w-full px-3 py-2 text-left text-sm hover:bg-canvas">
                      + {client.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={() => update({ status: session.status === "done" ? "planned" : "done" })}
              className={`mt-3 w-full ${session.status === "done" ? btnGhost : btnPrimary}`}
            >
              <CheckCircle2 className="h-4 w-4" /> {session.status === "done" ? "Marked done · undo" : "Mark class done"}
            </button>
          </section>

          <section className={`${card} p-4`}>
            <label>
              <span className="mb-1.5 block text-sm font-bold text-ink/80">Notes after class</span>
              <textarea value={session.notes} onChange={(event) => update({ notes: event.target.value })} rows={4} placeholder="What worked, what to change next week" className="w-full rounded-xl border border-line bg-white p-3 text-sm outline-none focus:border-accent/40" />
            </label>
          </section>

          <button type="button" onClick={remove} className="text-sm font-semibold text-muted hover:text-red-700">
            Delete this class session
          </button>
        </aside>
      </div>

      {pickerFor && (
        <ExercisePicker recent={recentNames} onPick={(names) => addExercises(pickerFor, names)} onClose={() => setPickerFor(null)} />
      )}
      {running && <ClassRunner title={group?.name || "Class"} blocks={session.blocks} onClose={() => setRunning(false)} />}
    </TrainerLayout>
  );
}
