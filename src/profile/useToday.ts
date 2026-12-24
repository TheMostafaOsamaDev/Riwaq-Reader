import { useEffect, useMemo, useState } from "react";
import { addDays, dayKey } from "./activity";

/** Today, kept right across midnight. */
export function useToday(): Date {
  const [key, setKey] = useState(() => dayKey(new Date()));
  useEffect(() => {
    const check = () => setKey(dayKey(new Date()));
    const t = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return useMemo(() => addDays(new Date(), 0), [key]);
}
