import type { TransitProvider } from "./types";
import { mvv } from "./mvv";

/**
 * Verfügbare Verkehrsverbünde. Ein weiterer Verbund (z. B. HVV, VBB, KVV) kommt hinzu, indem man
 * ein `TransitProvider`-Objekt schreibt (siehe providers/mvv.ts) und es hier einträgt.
 */
export const PROVIDERS: TransitProvider[] = [mvv];
export const DEFAULT_PROVIDER_ID = mvv.id;

export function getProvider(id: string | undefined): TransitProvider {
  return PROVIDERS.find(p => p.id === id) || PROVIDERS[0];
}
export type { TransitProvider } from "./types";
