import type { TransitProvider } from "./types";
import { BAVARIA, mvv } from "./mvv";
import { REGIONS } from "./regions";

/**
 * Verfügbare Verkehrsverbünde. Ein weiterer Verbund kommt hinzu, indem man
 * ihn in regions.ts einträgt (Daten von Transitous) oder ein eigenes `TransitProvider`-Objekt schreibt (siehe providers/mvv.ts).
 */
export const PROVIDERS: TransitProvider[] = [mvv, ...BAVARIA, ...REGIONS];
export const DEFAULT_PROVIDER_ID = mvv.id;

export function getProvider(id: string | undefined): TransitProvider {
  return PROVIDERS.find(p => p.id === id) || PROVIDERS[0];
}
export type { TransitProvider } from "./types";
