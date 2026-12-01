import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarPlus, CheckCircle2, Copy, Plus, Settings2, Users } from "lucide-react";
import TrainerLayout from "../components/TrainerLayout";
import PageHeader from "../components/ui/PageHeader";
import ClassGroupForm, { type GroupDraft } from "../components/ClassGroupForm";
import { btnGhost, btnPrimary, card } from "../components/ui/styles";
import {
  CLASS_TYPE_LABELS,
  blockSeconds,
  createClassSession,
  datesInWeek,
  formatClassDate,
  isoDate,
  loadGroups,
  loadSessionsBetween,
  mondayOf,
  saveGroup,
  scheduleLabel,
  type ClassGroup,
  type ClassSession,
} from "../lib/classes";
import { supabase } from "../lib/supabaseClient";

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export default function TrainerClasses() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<ClassGroup[]>([]);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [memberCounts, setMemberCounts] = useState<Map<string, number>>(new Map());
  const [weekOffset, setWeekOffset] = useState(1); // plan next week by default
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const thisMonday = useMemo(() => mondayOf(), []);
  const monday = addDays(thisMonday, weekOffset * 7);
  const sunday = addDays(monday, 6);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function load() {
    setIsLoading(true);
    const [{ groups: loaded, error: groupsError }, { sessions: loadedSessions }, members] = await Promise.all([
      loadGroups(),
      // Covers last week (for copying) through next week.
      loadSessionsBetween(isoDate(addDays(thisMonday, -7)), isoDate(addDays(thisMonday, 13))),
      supabase.from("class_group_members").select("group_id"),
    ]);
    setGroups(loaded);
    setSessions(loadedSessions);
    const counts = new Map<string, number>();
    ((members.data || []) as { group_id: string }[]).forEach((row) =>
      counts.set(row.group_id, (counts.get(row.group_id) || 0) + 1)
    );
    setMemberCounts(counts);
    setError(groupsError);
    setIsLoading(false);
  }

  async function createGroup(draft: GroupDraft) {
    setBusy("create");
    const { group, error: saveError } = await saveGroup(draft);
    setBusy("");
    if (saveError || !group) {
      setError(saveError || "Could not create class.");
      return;
    }
    setShowCreate(false);
    setGroups((current) => [...current, group]);
    setMessage(`${group.name} created. Tap a date below to program it.`);
  }

  function sessionOn(groupId: string, date: string) {
    return sessions.find((session) => session.group_id === groupId && session.session_date === date) || null;
  }

  // Latest earlier session of this class, to start from.
  function previousSession(groupId: string, date: string) {
    return (
      [...sessions]
        .filter((session) => session.group_id === groupId && session.session_date < date && session.blocks.length)
        .sort((a, b) => b.session_date.localeCompare(a.session_date))[0] || null
    );
  }

  async function program(group: ClassGroup, date: string) {
    const existing = sessionOn(group.id, date);
    if (existing) {
      navigate(`/classes/session/${existing.id}`);
      return;
    }
    setBusy(`${group.id}${date}`);
    const { session, error: createError } = await createClassSession(group, date);
    setBusy("");
    if (createError || !session) {
      setError(createError || "Could not create class session.");
      return;
    }
    navigate(`/classes/session/${session.id}`);
  }

  // Fill each empty date this week with the class from the same slot last week.
  async function copyLastWeek(group: ClassGroup) {
    const target = datesInWeek(group.days, monday);
    const source = datesInWeek(group.days, addDays(monday, -7));
    setBusy(`copy${group.id}`);
    let copied = 0;
    let skipped = 0;

    for (let index = 0; index < target.length; index += 1) {
      if (sessionOn(group.id, target[index])) {
        skipped += 1;
        continue;
      }
      const from = sessionOn(group.id, source[index]) || previousSession(group.id, target[index]);
      if (!from) continue;
      const { session, error: copyError } = await createClassSession(group, target[index], from);
      if (copyError || !session) {
        setError(copyError || "Copy failed.");
        break;
      }
      copied += 1;
      setSessions((current) => [...current, session]);
    }

    setBusy("");
    setMessage(
      copied
        ? `Copied ${copied} class${copied === 1 ? "" : "es"} for ${group.name}${skipped ? ` (${skipped} already programmed)` : ""}. Open each to tweak it.`
        : `Nothing to copy for ${group.name}: no earlier classes, or this week is already programmed.`
    );
  }

  const weekLabel = `${formatClassDate(isoDate(monday), { weekday: undefined })} – ${formatClassDate(isoDate(sunday), { weekday: undefined })}`;
  const allSlots = groups.flatMap((group) => datesInWeek(group.days, monday).map((date) => ({ group, date })));
  const programmed = allSlots.filter(({ group, date }) => sessionOn(group.id, date)?.blocks.length).length;

  return (
    <TrainerLayout>
      <PageHeader
        eyebrow="Group training"
        title="Classes"
        description="Program your small group and bootcamp classes for the week, track who came, and run them with a timer."
        actions={
          <button type="button" className={btnPrimary} onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> New class
          </button>
        }
      />

      {showCreate && (
        <section className={`${card} mb-4 p-4 sm:p-5`}>
          <h2 className="mb-3 font-display text-lg font-bold text-ink">New class</h2>
          <ClassGroupForm onSave={createGroup} onCancel={() => setShowCreate(false)} saving={busy === "create"} />
        </section>
      )}

      {message && (
        <p className="mb-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{message}</p>
      )}
      {error && (
        <p className="mb-4 rounded-2xl border border-red-100 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>
      )}

      {!isLoading && groups.length > 0 && (
        <section className={`${card} mb-4 flex flex-wrap items-center gap-3 p-3 sm:p-4`}>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1" role="tablist" aria-label="Week">
            {[
              [0, "This week"],
              [1, "Next week"],
            ].map(([offset, label]) => (
              <button
                key={offset}
                type="button"
                role="tab"
                aria-selected={weekOffset === offset}
                onClick={() => setWeekOffset(Number(offset))}
                className={`h-9 rounded-lg px-3 text-sm font-bold ${
                  weekOffset === offset ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted">{weekLabel}</p>
          <p className="ml-auto text-sm font-semibold text-ink">
            {programmed}/{allSlots.length} classes programmed
          </p>
        </section>
      )}

      {isLoading ? (
        <p className={`${card} p-6 text-sm font-semibold text-muted`}>Loading classes...</p>
      ) : groups.length === 0 ? (
        !showCreate && (
          <section className={`${card} flex flex-col items-center p-8 text-center`}>
            <CalendarPlus className="h-9 w-9 text-accent" />
            <h2 className="mt-3 font-display text-xl font-bold text-ink">Set up your classes</h2>
            <p className="mt-1 max-w-md text-sm text-muted">
              Create one for each class you run, e.g. "Small Group" on Tue & Thu and "Bootcamp" on Mon & Wed.
              Then program each date here every week.
            </p>
            <button type="button" className={`${btnPrimary} mt-4`} onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" /> Create your first class
            </button>
          </section>
        )
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((group) => {
            const dates = datesInWeek(group.days, monday);
            return (
              <article key={group.id} className={`${card} flex flex-col p-4 sm:p-5`}>
                <header className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-accent">
                      {CLASS_TYPE_LABELS[group.class_type]}
                    </p>
                    <h2 className="truncate font-display text-xl font-bold text-ink">{group.name}</h2>
                    <p className="text-sm text-muted">
                      {scheduleLabel(group)}
                      {group.location ? ` · ${group.location}` : ""}
                    </p>
                  </div>
                  <Link
                    to={`/classes/group/${group.id}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-line px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-canvas"
                  >
                    <Users className="h-3.5 w-3.5" /> {memberCounts.get(group.id) || 0}
                    <Settings2 className="ml-1 h-3.5 w-3.5" />
                  </Link>
                </header>

                {dates.length === 0 ? (
                  <p className="mt-4 rounded-2xl bg-canvas p-3 text-sm text-muted">
                    No days set. Open the class settings to pick its days.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2">
                    {dates.map((date) => {
                      const session = sessionOn(group.id, date);
                      const minutes = session
                        ? Math.round(session.blocks.reduce((sum, block) => sum + blockSeconds(block), 0) / 60)
                        : 0;
                      return (
                        <li key={date}>
                          <button
                            type="button"
                            onClick={() => program(group, date)}
                            disabled={busy === `${group.id}${date}`}
                            className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition ${
                              session ? "bg-canvas hover:bg-accent-soft" : "border-2 border-dashed border-line hover:border-accent/40 hover:bg-accent-soft"
                            }`}
                          >
                            <span className="w-24 shrink-0 text-sm font-bold text-ink">{formatClassDate(date)}</span>
                            {session ? (
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-ink">
                                  {session.title || session.focus || `${session.blocks.length} blocks`}
                                </span>
                                <span className="block truncate text-xs text-muted">
                                  {session.blocks.map((block) => block.name).filter(Boolean).join(" · ")}
                                  {minutes ? ` · ~${minutes} min timed` : ""}
                                </span>
                              </span>
                            ) : (
                              <span className="flex-1 text-sm font-semibold text-accent">
                                {busy === `${group.id}${date}` ? "Creating..." : "+ Program this class"}
                              </span>
                            )}
                            {session?.status === "done" && (
                              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Done" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {dates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => copyLastWeek(group)}
                    disabled={busy === `copy${group.id}`}
                    className={`${btnGhost} mt-3 self-start`}
                  >
                    <Copy className="h-4 w-4" /> {busy === `copy${group.id}` ? "Copying..." : "Copy last week"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </TrainerLayout>
  );
}
