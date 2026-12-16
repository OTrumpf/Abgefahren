// Zeitzone fest auf Berlin, damit Zeit- und Datumstests überall gleich laufen (lokal, CI)
export default function setup() {
  process.env.TZ = "Europe/Berlin";
}
