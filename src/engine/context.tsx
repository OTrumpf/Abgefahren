import { createContext, useContext, useSyncExternalStore } from "react";
import type { Engine, Snapshot } from "./Engine";

export const EngineContext = createContext<Engine | null>(null);

export function useEngine(): Engine {
  const e = useContext(EngineContext);
  if (!e) throw new Error("EngineContext fehlt");
  return e;
}
export function useSnapshot(): Snapshot {
  const e = useEngine();
  return useSyncExternalStore(e.subscribe, e.getSnapshot);
}
