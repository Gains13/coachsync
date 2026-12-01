import { useEffect, useMemo, useState } from "react";
import { Dumbbell, X } from "lucide-react";
import { exerciseImageUrls } from "../lib/exerciseImages";

type ExerciseImageProps = {
  name: string;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg";
  // Large images can be tapped to open a full view with both positions.
  zoomable?: boolean;
  className?: string;
};

const SIZES = {
  sm: "h-12 w-12 rounded-xl",
  md: "h-20 w-20 rounded-2xl",
  lg: "aspect-[4/3] w-full rounded-2xl",
};

// Shows the exercise's start and end photos, alternating like a demo.
export default function ExerciseImage({
  name,
  imageUrl,
  size = "md",
  zoomable = true,
  className = "",
}: ExerciseImageProps) {
  const urls = useMemo(() => exerciseImageUrls(name, imageUrl), [name, imageUrl]);
  const [tick, setTick] = useState(0);
  const [failedUrl, setFailedUrl] = useState("");
  const [open, setOpen] = useState(false);
  const frame = urls.length ? tick % urls.length : 0;
  const failed = failedUrl !== "" && urls.includes(failedUrl);

  useEffect(() => {
    if (urls.length < 2) return;
    const timer = window.setInterval(() => setTick((current) => current + 1), 1400);
    return () => window.clearInterval(timer);
  }, [urls]);

  const box = `${SIZES[size]} shrink-0 overflow-hidden border border-line bg-canvas ${className}`;

  if (urls.length === 0 || failed) {
    return (
      <div className={`${box} flex items-center justify-center text-muted`} aria-hidden="true">
        <Dumbbell className={size === "lg" ? "h-10 w-10" : "h-5 w-5"} />
      </div>
    );
  }

  const image = (
    <img
      src={urls[frame]}
      alt={`${name} demonstration`}
      loading="lazy"
      onError={() => setFailedUrl(urls[frame])}
      className="h-full w-full object-cover"
    />
  );

  return (
    <>
      {zoomable ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`${box} block cursor-zoom-in`}
          aria-label={`View ${name} pictures`}
        >
          {image}
        </button>
      ) : (
        <div className={box}>{image}</div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/70 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`${name} pictures`}
        >
          <div
            className="w-full max-w-2xl rounded-[18px] bg-white p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="font-bold text-ink">{name}</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1 text-muted hover:bg-canvas"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className={`grid gap-3 ${urls.length > 1 ? "sm:grid-cols-2" : ""}`}>
              {urls.map((url, index) => (
                <figure key={url}>
                  <img
                    src={url}
                    alt={`${name} ${index === 0 ? "start" : "end"} position`}
                    className="w-full rounded-xl border border-line object-cover"
                  />
                  {urls.length > 1 && (
                    <figcaption className="mt-1 text-center text-xs font-semibold text-muted">
                      {index === 0 ? "Start" : "Finish"}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
