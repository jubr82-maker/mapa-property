"use client";

import { useEffect, useState } from "react";
import { formatTime } from "@/lib/datetime";


export function LiveClock({ className = "" }: { className?: string }) {
  const [time, setTime] = useState<string>("--:--");

  useEffect(() => {
    const tick = () => setTime(formatTime(new Date(), "fr-LU"));
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  return <span className={className}>{time}</span>;
}
