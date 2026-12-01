import { useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { readThemeChoice, saveThemeChoice, type ThemeChoice } from "../lib/theme";

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Auto", icon: Monitor },
];

// Light / Dark / Auto switch for the sidebar.
export default function ThemeToggle({ className = "" }: { className?: string }) {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice);

  return (
    <div
      className={`grid grid-cols-3 gap-1 rounded-xl border border-line bg-canvas p-1 ${className}`}
      role="radiogroup"
      aria-label="Theme"
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={choice === value}
          onClick={() => {
            setChoice(value);
            saveThemeChoice(value);
          }}
          className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg text-xs font-semibold transition ${
            choice === value ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
          {label}
        </button>
      ))}
    </div>
  );
}
