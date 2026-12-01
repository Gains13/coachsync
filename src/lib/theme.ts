// Light / dark theme. The choice is per device (browser storage); "system"
// follows the phone or computer setting. index.html applies it before load.
export type ThemeChoice = "light" | "dark" | "system";

const KEY = "coachsync-theme";
const media = () =>
  typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

export function readThemeChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && !!media()?.matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

export function saveThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked: the theme still applies for this visit.
  }
  applyTheme(choice);
}

// Keep "system" in sync when the device switches between light and dark.
export function watchSystemTheme() {
  const query = media();
  if (!query) return () => {};
  const onChange = () => {
    if (readThemeChoice() === "system") applyTheme("system");
  };
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
