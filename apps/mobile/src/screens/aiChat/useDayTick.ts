// INFO: the current date as state, renewed at the next local midnight and whenever the app turns active again, so the group titles and the meta of the AI history change at a day change while the screen stays open.
import { useEffect, useState } from "react";
import { AppState } from "react-native";

export function useDayTick(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const current = new Date();
      const midnight = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1);
      timer = setTimeout(() => {
        setNow(new Date());
        schedule();
      }, midnight.getTime() - current.getTime());
    };
    schedule();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      clearTimeout(timer);
      setNow(new Date());
      schedule();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  return now;
}
