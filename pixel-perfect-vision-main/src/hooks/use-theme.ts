import { useCallback, useEffect, useState } from "react";

export type Theme = "dark" | "light";
const KEY = "havenmesh.theme";

/** Runs before paint (see __root head scripts) so the stored theme never flashes. */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light")document.documentElement.classList.remove("dark")}catch(e){}`;

export function useTheme(): { theme: Theme; toggle: () => void } {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);
  const toggle = useCallback(() => {
    const next: Theme = document.documentElement.classList.contains("dark") ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* preference just won't persist */
    }
    setTheme(next);
  }, []);
  return { theme, toggle };
}
