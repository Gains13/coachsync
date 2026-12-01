import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import ExerciseImage from "./ExerciseImage";
import { supabase } from "../lib/supabaseClient";
import { findCatalogExercise } from "../lib/exerciseImages";

const BUCKET = "exercise-images";
const MAX_BYTES = 5 * 1024 * 1024;

// Picture for a programmed exercise: auto-matched from the exercise library,
// or a custom one the trainer pastes or uploads.
export default function ExerciseImageField({
  exerciseName,
  value,
  onChange,
}: {
  exerciseName: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");

  const match = exerciseName.trim() ? findCatalogExercise(exerciseName) : null;

  async function upload(file: File) {
    setError("");
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Image must be under 5 MB.");
      return;
    }

    setIsUploading(true);
    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, {
      cacheControl: "31536000",
      upsert: false,
    });
    setIsUploading(false);

    if (uploadError) {
      setError(
        "Upload failed: " +
          uploadError.message +
          (/bucket/i.test(uploadError.message) ? " (run the latest Supabase migration)" : "")
      );
      return;
    }

    onChange(supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
  }

  return (
    <div>
      <label className="mb-2 block text-sm font-bold text-ink/80">Picture</label>
      <div className="flex items-start gap-3">
        <ExerciseImage name={exerciseName} imageUrl={value} size="md" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-xs text-muted">
            {value
              ? "Custom picture."
              : match
              ? `Auto: ${match.name}`
              : exerciseName.trim()
              ? "No automatic match. Add your own picture."
              : "Type an exercise name to find a picture."}
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              value={value}
              onChange={(event) => onChange(event.target.value)}
              placeholder="Paste image link (optional)"
              className="h-9 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-accent/40"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={isUploading}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-60"
            >
              <ImagePlus className="h-4 w-4" /> {isUploading ? "Uploading..." : "Upload"}
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange("")}
                className="h-9 rounded-xl px-2 text-sm font-semibold text-muted hover:text-ink"
              >
                Use auto
              </button>
            )}
          </div>
          {error && <p className="text-xs font-semibold text-red-700">{error}</p>}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) upload(file);
          event.target.value = "";
        }}
      />
    </div>
  );
}
