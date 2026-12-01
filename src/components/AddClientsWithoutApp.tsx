import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { addClientWithoutApp, type CoachingType } from "../lib/coaching";
import { btnPrimary, card } from "./ui/styles";

type Row = { name: string; email: string };
type Result = { name: string; ok: boolean; message: string; userId?: string };

const EMAIL = /[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+/;

// One client per line: "Jane Doe" or "Jane Doe, jane@email.com".
function parseRows(text: string): Row[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const email = line.match(EMAIL)?.[0] || "";
      const name = line
        .replace(email, "")
        .replace(/[<>]/g, "")
        .replace(/^[\s,;\-•*\d.)]+|[\s,;-]+$/g, "")
        .replace(/\s+/g, " ")
        .trim();
      return { name, email: email.toLowerCase() };
    })
    .filter((row) => row.name);
}

export default function AddClientsWithoutApp() {
  const [text, setText] = useState("");
  const [coachingType, setCoachingType] = useState<CoachingType>("in_person");
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<Result[]>([]);

  const rows = useMemo(() => parseRows(text), [text]);

  async function addAll() {
    if (rows.length === 0) return;
    setIsSaving(true);
    setResults([]);
    setProgress(0);

    const done: Result[] = [];
    // One at a time keeps client IDs unique and the server happy.
    for (const row of rows) {
      const { data, error } = await addClientWithoutApp({
        fullName: row.name,
        email: row.email,
        coachingType,
      });
      done.push(
        error || !data?.userId
          ? { name: row.name, ok: false, message: error || "Not added." }
          : { name: row.name, ok: true, message: `Client ID ${data.clientId}`, userId: data.userId }
      );
      setResults([...done]);
      setProgress(done.length);
    }

    setIsSaving(false);
    // Keep only the lines that failed so they can be fixed and retried.
    const failed = new Set(done.filter((result) => !result.ok).map((result) => result.name));
    setText(
      rows
        .filter((row) => failed.has(row.name))
        .map((row) => (row.email ? `${row.name}, ${row.email}` : row.name))
        .join("\n")
    );
  }

  const added = results.filter((result) => result.ok).length;

  return (
    <section className={`${card} p-4 sm:p-6`}>
      <h2 className="font-display text-xl font-bold text-ink">Add clients without the app</h2>
      <p className="mt-1 text-sm leading-6 text-muted">
        For clients you program and track yourself. They get a full client record (plans,
        sessions, progression) but no login and no emails. You can give any of them app
        access later from their client page.
      </p>

      <label className="mt-4 block">
        <span className="mb-2 block text-sm font-bold text-ink/80">
          Clients, one per line <span className="font-normal text-muted">(email optional)</span>
        </span>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={8}
          disabled={isSaving}
          placeholder={"Jane Doe\nMarcus Lee, marcus@email.com\nPriya Patel"}
          className="w-full rounded-2xl border border-line bg-white p-3 font-mono text-sm outline-none focus:border-accent/40 disabled:opacity-60"
        />
      </label>

      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-muted">Coaching:</span>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1" role="radiogroup" aria-label="Coaching type">
            {(
              [
                ["in_person", "In person"],
                ["online", "Online"],
              ] as [CoachingType, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={coachingType === value}
                onClick={() => setCoachingType(value)}
                className={`h-8 rounded-lg px-3 text-sm font-bold ${
                  coachingType === value ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={addAll}
          disabled={isSaving || rows.length === 0}
          className={`${btnPrimary} sm:ml-auto`}
        >
          {isSaving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Adding {progress + 1} of {rows.length}...
            </>
          ) : rows.length === 0 ? (
            "Add clients"
          ) : (
            `Add ${rows.length} client${rows.length === 1 ? "" : "s"}`
          )}
        </button>
      </div>

      {results.length > 0 && (
        <div className="mt-5">
          <p className="text-sm font-bold text-ink">
            {added} of {results.length} added
            {!isSaving && added > 0 && (
              <>
                {" · "}
                <Link to="/programming" className="text-accent hover:underline">
                  Go to weekly programming
                </Link>
              </>
            )}
          </p>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">
            {results.map((result, index) => (
              <li key={`${result.name}${index}`} className="flex items-center gap-2 px-3 py-2 text-sm">
                {result.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Added" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-red-600" aria-label="Failed" />
                )}
                {result.userId ? (
                  <Link to={`/clients/${result.userId}`} className="font-semibold text-ink hover:text-accent">
                    {result.name}
                  </Link>
                ) : (
                  <span className="font-semibold text-ink">{result.name}</span>
                )}
                <span className={`ml-auto truncate text-xs ${result.ok ? "text-muted" : "text-red-700"}`}>
                  {result.message}
                </span>
              </li>
            ))}
          </ul>
          {!isSaving && results.some((result) => !result.ok) && (
            <p className="mt-2 text-xs text-muted">The ones that failed are left in the box above to fix and retry.</p>
          )}
        </div>
      )}
    </section>
  );
}
