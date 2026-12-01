import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, Search } from "lucide-react";
import TrainerLayout from "../components/TrainerLayout";
import PageHeader from "../components/ui/PageHeader";
import ClassGroupForm, { type GroupDraft } from "../components/ClassGroupForm";
import { btnPrimary, card } from "../components/ui/styles";
import { supabase } from "../lib/supabaseClient";
import {
  CLASS_TYPE_LABELS,
  formatClassDate,
  friendlyError,
  loadClientOptions,
  loadGroupSessions,
  loadMembers,
  saveGroup,
  scheduleLabel,
  setMembers,
  type ClassGroup,
  type ClassSession,
  type ClientOption,
} from "../lib/classes";

export default function ClassGroupPage() {
  const { groupId = "" } = useParams();
  const navigate = useNavigate();
  const [group, setGroup] = useState<ClassGroup | null>(null);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [savedMembers, setSavedMembers] = useState<Set<string>>(new Set());
  const [members, setMembersState] = useState<Set<string>>(new Set());
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      const [groupResult, clientList, memberResult, sessionResult] = await Promise.all([
        supabase.from("class_groups").select("*").eq("id", groupId).maybeSingle(),
        loadClientOptions(),
        loadMembers(groupId),
        loadGroupSessions(groupId),
      ]);
      if (groupResult.error || !groupResult.data) {
        setError(groupResult.error ? friendlyError(groupResult.error.message) : "Class not found.");
        return;
      }
      setGroup(groupResult.data as ClassGroup);
      setClients(clientList);
      setSavedMembers(new Set(memberResult.memberIds));
      setMembersState(new Set(memberResult.memberIds));
      setSessions(sessionResult.sessions);
    })();
  }, [groupId]);

  const names = useMemo(() => new Map(clients.map((client) => [client.id, client.name])), [clients]);
  const changed =
    members.size !== savedMembers.size || [...members].some((id) => !savedMembers.has(id));

  const attendance = useMemo(() => {
    const done = sessions.filter((session) => session.status === "done");
    const counts = new Map<string, number>();
    done.forEach((session) => session.attendee_ids.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1)));
    return { total: done.length, counts };
  }, [sessions]);

  async function saveSettings(draft: GroupDraft) {
    if (!group) return;
    setBusy("settings");
    const { group: saved, error: saveError } = await saveGroup({ ...group, ...draft, id: group.id });
    setBusy("");
    if (saveError || !saved) {
      setError(saveError || "Could not save.");
      return;
    }
    setGroup(saved);
    setEditing(false);
    setMessage("Class updated.");
  }

  async function saveRoster() {
    setBusy("roster");
    const add = [...members].filter((id) => !savedMembers.has(id));
    const remove = [...savedMembers].filter((id) => !members.has(id));
    const saveError = await setMembers(groupId, add, remove);
    setBusy("");
    if (saveError) {
      setError(saveError);
      return;
    }
    setSavedMembers(new Set(members));
    setMessage(`Roster saved: ${members.size} client${members.size === 1 ? "" : "s"}.`);
  }

  async function archive() {
    if (!group || !window.confirm(`Archive ${group.name}? It disappears from Classes; its history is kept.`)) return;
    const { error: saveError } = await saveGroup({ ...group, archived: true });
    if (saveError) setError(saveError);
    else navigate("/classes");
  }

  function toggle(id: string) {
    setMembersState((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (!group) {
    return (
      <TrainerLayout>
        <PageHeader backTo="/classes" backLabel="Classes" title="Class" />
        <p className={`${card} p-6 text-sm font-semibold ${error ? "text-red-700" : "text-muted"}`}>{error || "Loading..."}</p>
      </TrainerLayout>
    );
  }

  const visibleClients = clients.filter((client) => client.name.toLowerCase().includes(query.toLowerCase()));

  return (
    <TrainerLayout>
      <PageHeader
        backTo="/classes"
        backLabel="Classes"
        eyebrow={CLASS_TYPE_LABELS[group.class_type]}
        title={group.name}
        description={`${scheduleLabel(group)}${group.location ? ` · ${group.location}` : ""}`}
        actions={
          <button type="button" className="text-sm font-semibold text-muted hover:text-red-700" onClick={archive}>
            Archive class
          </button>
        }
      />

      {message && (
        <p className="mb-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">{message}</p>
      )}
      {error && <p className="mb-4 rounded-2xl border border-red-100 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className={`${card} p-4 sm:p-5`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-ink">Roster</h2>
            <span className="text-sm text-muted">{members.size} in class</span>
          </div>
          <label className="relative mt-3 block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a client"
              className="h-10 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-sm outline-none focus:border-accent/40"
            />
          </label>
          {clients.length === 0 ? (
            <p className="mt-3 text-sm text-muted">
              No clients yet. <Link to="/create-client" className="font-semibold text-accent">Add clients</Link> first,
              including ones who don't use the app.
            </p>
          ) : (
            <ul className="mt-2 max-h-[26rem] overflow-y-auto">
              {visibleClients.map((client) => (
                <li key={client.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-canvas">
                    <input
                      type="checkbox"
                      checked={members.has(client.id)}
                      onChange={() => toggle(client.id)}
                      className="h-5 w-5 accent-[var(--color-accent)]"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{client.name}</span>
                    {client.noApp && <span className="text-xs text-muted">No app</span>}
                    {attendance.total > 0 && members.has(client.id) && (
                      <span className="text-xs text-muted">
                        {attendance.counts.get(client.id) || 0}/{attendance.total}
                      </span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={saveRoster} disabled={!changed || busy === "roster"} className={`${btnPrimary} mt-3`}>
            {busy === "roster" ? "Saving..." : changed ? "Save roster" : "Roster saved"}
          </button>
        </section>

        <div className="space-y-4">
          <section className={`${card} p-4 sm:p-5`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-ink">Schedule</h2>
              {!editing && (
                <button type="button" onClick={() => setEditing(true)} className="text-sm font-semibold text-accent">
                  Edit
                </button>
              )}
            </div>
            {editing ? (
              <div className="mt-3">
                <ClassGroupForm initial={group} onSave={saveSettings} onCancel={() => setEditing(false)} saving={busy === "settings"} />
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted">{scheduleLabel(group)}</p>
            )}
          </section>

          <section className={`${card} p-4 sm:p-5`}>
            <h2 className="font-display text-lg font-bold text-ink">Past and upcoming classes</h2>
            {sessions.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Nothing programmed yet. Plan dates from the Classes page.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {sessions.map((session) => (
                  <li key={session.id}>
                    <Link to={`/classes/session/${session.id}`} className="flex items-center gap-3 py-2.5 hover:text-accent">
                      <span className="w-28 shrink-0 text-sm font-semibold text-ink">{formatClassDate(session.session_date)}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-muted">
                        {session.title || session.blocks.map((block) => block.name).join(" · ") || "Untitled"}
                      </span>
                      {session.status === "done" ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-4 w-4" /> {session.attendee_ids.length}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {sessions.some((session) => session.attendee_ids.some((id) => !names.has(id))) && (
              <p className="mt-2 text-xs text-muted">Some attendees are no longer clients.</p>
            )}
          </section>
        </div>
      </div>
    </TrainerLayout>
  );
}
