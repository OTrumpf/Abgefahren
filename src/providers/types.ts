import type { Departure, Leg, StopHit } from "../types";

export interface RouteQuery {
  from: string;
  to: string;
  when: Date;
  /** true: `when` ist die gewünschte Ankunftszeit */
  arrival: boolean;
  /** Länge des Suchfensters in Minuten (nur Quellen mit `gentle`) */
  windowMin?: number;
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
 * Haltestellen-IDs sollen eine DHID enthalten (z. B. "de:09174:6800"), damit der DB-Abgleich funktioniert.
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
  /** Sichtbarer Verweis auf die Datenquelle, falls die Quelle ihn verlangt */
  attribution?: { label: string; url: string };
  /** Quelle bittet um wenige Abfragen: eine breite Suche statt vieler kleiner, selteneres Auffrischen */
  gentle?: boolean;
  /** Haltestellen-ID so, wie sie in `Leg.fromId`/`toId` steht (ohne Steig) */
  stationKey(id: string): string | null;
  /** Gehört die Haltestellen-ID zu diesem Verbund? */
  isValidStopId(id: string): boolean;
  searchStops(query: string, signal?: AbortSignal): Promise<StopHit[]>;
  /** Verbindungen als Listen von Abschnitten */
  routes(q: RouteQuery): Promise<Leg[][]>;
  departures(stopId: string, q: DepartureQuery): Promise<Departure[]>;
}
