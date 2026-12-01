// Light / dark theme. Preference: "light" | "dark" | "system" (default),
// stored per device. The resolved theme is set as <html data-theme="...">.
const KEY = "samwoo.theme";
const media = typeof window !== "undefined" ? window.matchMedia?.("(prefers-color-scheme: dark)") : null;

export function getThemePreference() {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

export function resolveTheme(pref = getThemePreference()) {
  return pref === "system" ? (media?.matches ? "dark" : "light") : pref;
}

export function applyTheme(pref = getThemePreference()) {
  const theme = resolveTheme(pref);
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0a1730" : "#10295a");
  return theme;
}

export function setThemePreference(pref) {
  try {
    if (pref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
  return applyTheme(pref);
}

// Follow the device setting live while the preference is "system".
media?.addEventListener?.("change", () => {
  if (getThemePreference() === "system") applyTheme("system");
});
