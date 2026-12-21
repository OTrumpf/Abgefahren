import { transitousProvider } from "./transitous";

/** Verbünde außerhalb Bayerns, die über Transitous abgefragt werden. Reihenfolge = Reihenfolge in der Auswahl. */
export const REGIONS = [
  transitousProvider({ id: "vvs", name: "VVS", longName: "Verkehrs- und Tarifverbund Stuttgart", region: "Stuttgart", center: [48.7838, 9.1816], url: "https://www.vvs.de/" }),
  transitousProvider({ id: "kvv", name: "KVV", longName: "Karlsruher Verkehrsverbund", region: "Karlsruhe", center: [48.9937, 8.4017], url: "https://www.kvv.de/" }),
  transitousProvider({ id: "vrn", name: "VRN", longName: "Verkehrsverbund Rhein-Neckar", region: "Mannheim, Heidelberg", center: [49.4796, 8.4699], url: "https://www.vrn.de/" }),
  transitousProvider({ id: "rmv", name: "RMV", longName: "Rhein-Main-Verkehrsverbund", region: "Frankfurt Rhein-Main", center: [50.1071, 8.6638], url: "https://www.rmv.de/" }),
  transitousProvider({ id: "vrs", name: "VRS", longName: "Verkehrsverbund Rhein-Sieg", region: "Köln, Bonn", center: [50.943, 6.9589], url: "https://www.vrs.de/" }),
  transitousProvider({ id: "vrr", name: "VRR", longName: "Verkehrsverbund Rhein-Ruhr", region: "Ruhrgebiet, Düsseldorf", center: [51.4513, 7.0139], url: "https://www.vrr.de/" }),
  transitousProvider({ id: "gvh", name: "GVH", longName: "Großraum-Verkehr Hannover", region: "Hannover", center: [52.3765, 9.741], url: "https://www.gvh.de/" }),
  transitousProvider({ id: "vbn", name: "VBN", longName: "Verkehrsverbund Bremen/Niedersachsen", region: "Bremen", center: [53.0832, 8.8138], url: "https://www.vbn.de/" }),
  transitousProvider({ id: "hvv", name: "hvv", longName: "Hamburger Verkehrsverbund", region: "Hamburg", center: [53.5528, 10.0067], url: "https://www.hvv.de/" }),
  transitousProvider({ id: "vbb", name: "VBB", longName: "Verkehrsverbund Berlin-Brandenburg", region: "Berlin, Brandenburg", center: [52.5251, 13.3694], url: "https://www.vbb.de/" }),
  transitousProvider({ id: "mdv", name: "MDV", longName: "Mitteldeutscher Verkehrsverbund", region: "Leipzig, Halle", center: [51.3455, 12.3821], url: "https://www.mdv.de/" }),
  transitousProvider({ id: "vvo", name: "VVO", longName: "Verkehrsverbund Oberelbe", region: "Dresden", center: [51.0404, 13.7323], url: "https://www.vvo-online.de/" }),
  transitousProvider({ id: "de", name: "Nahverkehr", longName: "Nahverkehr in ganz Deutschland", region: "ganz Deutschland", center: null, url: "https://www.bahn.de/" })
];
