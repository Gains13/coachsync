import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import ExerciseImage from "./ExerciseImage";
import { searchCatalog } from "../lib/exerciseImages";

type ExercisePickerProps = {
  onPick: (names: string[]) => void;
  onClose: () => void;
  // Exercises this person has done before, shown first.
  recent?: string[];
};

export default function ExercisePicker({ onPick, onClose, recent = [] }: ExercisePickerProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const recentMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recent.filter((name) => !q || name.toLowerCase().includes(q)).slice(0, 8);
  }, [recent, query]);

  const catalogMatches = useMemo(() => {
    const recentSet = new Set(recent.map((name) => name.toLowerCase()));
    return searchCatalog(query, 40).filter((exercise) => !recentSet.has(exercise.name.toLowerCase()));
  }, [query, recent]);

  function toggle(name: string) {
    setSelected((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name]
    );
  }

  const trimmed = query.trim();
  const exactExists =
    recent.some((name) => name.toLowerCase() === trimmed.toLowerCase()) ||
    catalogMatches.some((exercise) => exercise.name.toLowerCase() === trimmed.toLowerCase());

  function row(name: string, detail: string) {
    const isSelected = selected.includes(name);
    return (
      <li key={name}>
        <button
          type="button"
          onClick={() => toggle(name)}
          aria-pressed={isSelected}
          className={`flex w-full items-center gap-3 rounded-xl p-2 text-left transition ${
            isSelected ? "bg-accent-soft ring-2 ring-accent/40" : "hover:bg-canvas"
          }`}
        >
          <ExerciseImage name={name} size="sm" zoomable={false} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink">{name}</span>
            {detail && <span className="block truncate text-xs capitalize text-muted">{detail}</span>}
          </span>
          {isSelected && (
            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-white">
              {selected.indexOf(name) + 1}
            </span>
          )}
        </button>
      </li>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Add exercises">
      <div className="flex h-[88vh] w-full max-w-lg flex-col rounded-t-[22px] bg-white sm:h-[80vh] sm:rounded-[18px]">
        <div className="flex items-center gap-2 border-b border-line p-3">
          <Search className="h-5 w-5 shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search exercises (e.g. db bench, rdl, squat)"
            className="h-10 min-w-0 flex-1 text-base outline-none"
          />
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-muted hover:bg-canvas">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {trimmed && !exactExists && (
            <button
              type="button"
              onClick={() => toggle(trimmed)}
              className="mb-2 flex w-full items-center gap-2 rounded-xl border border-dashed border-accent/40 p-3 text-left text-sm font-semibold text-accent hover:bg-accent-soft"
            >
              <Plus className="h-4 w-4" />
              {selected.includes(trimmed) ? "Selected: " : "Add custom: "}"{trimmed}"
            </button>
          )}

          {recentMatches.length > 0 && (
            <>
              <p className="px-2 pb-1 pt-2 text-xs font-bold uppercase tracking-wide text-muted">Your exercises</p>
              <ul>{recentMatches.map((name) => row(name, ""))}</ul>
            </>
          )}

          <p className="px-2 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-muted">Exercise library</p>
          {catalogMatches.length === 0 ? (
            <p className="px-2 py-4 text-sm text-muted">No matches. Add it as a custom exercise above.</p>
          ) : (
            <ul>
              {catalogMatches.map((exercise) =>
                row(exercise.name, [exercise.muscle, exercise.equipment].filter(Boolean).join(" · "))
              )}
            </ul>
          )}
        </div>

        <div className="border-t border-line p-3">
          <button
            type="button"
            disabled={selected.length === 0}
            onClick={() => onPick(selected)}
            className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent text-sm font-bold text-white hover:bg-accent-dark disabled:opacity-50"
          >
            {selected.length === 0
              ? "Select exercises"
              : `Add ${selected.length} exercise${selected.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
