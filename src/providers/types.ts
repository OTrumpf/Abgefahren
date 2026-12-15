import type { Departure, Leg, StopHit } from "../types";

export interface RouteQuery {
  from: string;
  to: string;
  when: Date;
  /** true: `when` ist die gewünschte Ankunftszeit */
  arrival: boolean;
}

export interface DepartureQuery {
  limit: number;
  offsetMinutes?: number;
  /** Verkehrsmittel (SBAHN, UBAHN, TRAM, BUS, REGIONAL_BUS, BAHN); ohne Angabe alle */
  types?: string[];
}

/**
 * Ein Verkehrsverbund bzw. eine Auskunftsquelle. Alles, was nur für einen Verbund gilt
 * (Schnittstelle, Haltestellen-IDs, Verkehrsmittel-Namen), steckt hinter diesem Interface.
 * Haltestellen-IDs sollen DHIDs sein (z. B. "de:09174:6800"), damit der DB-Abgleich funktioniert.
 */
export interface TransitProvider {
  id: string;
  /** Kurzname, z. B. "MVV" */
  name: string;
  /** Ausführlicher Name, z. B. "Münchner Verkehrs- und Tarifverbund" */
  longName: string;
  /** Gebiet, z. B. "München und Umland" */
  region: string;
  /** Hinweis zur Datenquelle für die Info-Seite */
  sourceNote: string;
  /** Offizielle Auskunft zum Gegenprüfen */
  officialUrl: string;
  officialLabel: string;
  /** Gehört die Haltestellen-ID zu diesem Verbund? */
  isValidStopId(id: string): boolean;
  searchStops(query: string, signal?: AbortSignal): Promise<StopHit[]>;
  /** Verbindungen als Listen von Abschnitten */
  routes(q: RouteQuery): Promise<Leg[][]>;
  departures(stopId: string, q: DepartureQuery): Promise<Departure[]>;
}
