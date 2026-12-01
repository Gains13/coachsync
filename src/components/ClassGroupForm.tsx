import { useState } from "react";
import { CLASS_TYPE_LABELS, WEEKDAYS, type ClassGroup, type ClassType } from "../lib/classes";
import { btnGhost, btnPrimary } from "./ui/styles";

export type GroupDraft = Pick<ClassGroup, "name" | "class_type" | "days" | "start_time" | "location"> & {
  id?: string;
};

export default function ClassGroupForm({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial?: Partial<GroupDraft>;
  onSave: (group: GroupDraft) => void;
  onCancel?: () => void;
  saving?: boolean;
}) {
  const [draft, setDraft] = useState<GroupDraft>({
    id: initial?.id,
    name: initial?.name || "",
    class_type: initial?.class_type || "small_group",
    days: initial?.days || [],
    start_time: initial?.start_time || "",
    location: initial?.location || "",
  });

  const input =
    "h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none focus:border-accent/40";

  function toggleDay(day: number) {
    setDraft((current) => ({
      ...current,
      days: current.days.includes(day) ? current.days.filter((value) => value !== day) : [...current.days, day],
    }));
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.name.trim()) onSave(draft);
      }}
      className="space-y-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-sm font-bold text-ink/80">Class name</span>
          <input
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            placeholder="e.g. Small Group Strength"
            className={input}
            required
          />
        </label>
        <div>
          <span className="mb-1.5 block text-sm font-bold text-ink/80">Type</span>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1" role="radiogroup" aria-label="Class type">
            {(Object.keys(CLASS_TYPE_LABELS) as ClassType[]).map((type) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={draft.class_type === type}
                onClick={() => setDraft({ ...draft, class_type: type })}
                className={`h-9 rounded-lg text-xs font-bold sm:text-sm ${
                  draft.class_type === type ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
                }`}
              >
                {CLASS_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-bold text-ink/80">Days</span>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((label, day) => (
            <button
              key={label}
              type="button"
              aria-pressed={draft.days.includes(day)}
              onClick={() => toggleDay(day)}
              className={`h-10 w-12 rounded-xl text-sm font-bold transition ${
                draft.days.includes(day) ? "bg-accent text-white" : "border border-line bg-white text-ink hover:bg-canvas"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-sm font-bold text-ink/80">Time</span>
          <input
            value={draft.start_time}
            onChange={(event) => setDraft({ ...draft, start_time: event.target.value })}
            placeholder="e.g. 6:00 pm"
            className={input}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-bold text-ink/80">Location</span>
          <input
            value={draft.location}
            onChange={(event) => setDraft({ ...draft, location: event.target.value })}
            placeholder="Optional"
            className={input}
          />
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving || !draft.name.trim()} className={btnPrimary}>
          {saving ? "Saving..." : draft.id ? "Save class" : "Create class"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={btnGhost}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
