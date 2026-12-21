import { IMPRESSUM } from "../config/impressum";
import { PROVIDERS } from "../providers";

const Todo = ({ children }: { children: string }) => <span className="todo">{children}</span>;

export function Impressum({ onBack }: { onBack: () => void }) {
  const i = IMPRESSUM;
  return (
    <main className="page">
      <button type="button" className="btn" onClick={onBack} style={{ alignSelf: "flex-start" }}>Zurück</button>
      <h1>Impressum</h1>
      <h2>Angaben gemäß § 5 DDG</h2>
      <p>
        {i.name ?? <Todo>[Name des Betreibers – bitte in src/config/impressum.ts ergänzen]</Todo>}<br />
        {i.street ? <>{i.street}<br /></> : null}
        {i.city ?? <Todo>[Ort]</Todo>}
      </p>
      <h2>Kontakt</h2>
      <p>E-Mail: <a href={`mailto:${i.email}`}>{i.email}</a></p>
      <h2>Haftung für Inhalte</h2>
      <p>Abfahrtszeiten, Verspätungen und Ausfälle sind Prognosen der Verkehrsunternehmen und stammen aus den Schnittstellen der Anbieter. Alle Angaben ohne Gewähr. Im Zweifel gilt die offizielle Auskunft des jeweiligen Verkehrsverbunds:</p>
      <ul>{PROVIDERS.map(p => <li key={p.id}><a href={p.officialUrl} target="_blank" rel="noopener">{p.officialLabel}</a> ({p.name})</li>)}</ul>
      <h2>Datenschutz</h2>
      <p>Abgefahren hat kein Benutzerkonto und speichert Einstellungen (Strecken, Tage, Zeiten, Fußwege, zuletzt geladene Verbindungen und optional den DB-Zugang) ausschließlich im Browser deines Geräts. Es gibt keinen eigenen Server und keine Auswertung deiner Nutzung.</p>
      <p>Beim Aufruf fragt dein Browser direkt bei Drittanbietern an, die dadurch deine IP-Adresse erhalten:</p>
      <ul>
        <li>die Fahrplanauskunft für Verbindungen, Abfahrten und die Haltestellensuche: in Bayern die MVG (www.mvg.de), in allen anderen Netzen Transitous (api.transitous.org),</li>
        <li>OpenStreetMap (tile.openstreetmap.org) für die Kartenkacheln, sobald eine Karte angezeigt wird,</li>
        <li>Open-Meteo (api.open-meteo.com) für das Wetter an den Haltestellen,</li>
        <li>optional die Deutsche Bahn (apis.deutschebahn.com) für den S-Bahn-Abgleich, nur wenn du den DB-Vergleich einschaltest,</li>
        <li>GitHub Pages als Hoster dieser Seite.</li>
      </ul>
      <p>Wenn du eine Strecke teilst, stehen Haltestellen, Tage und Zeiten im Link selbst. Der Teil hinter dem # wird nicht an den Hoster übertragen.</p>
      <p>Den Standort verwendet die App nur, wenn du in einer Karte auf „Mein Standort“ tippst. Er bleibt auf deinem Gerät.</p>
      <h2>Quellen und Lizenzen</h2>
      <p>Fahrplandaten außerhalb Bayerns: <a href="https://transitous.org/sources/" target="_blank" rel="noopener">Transitous und die dort genannten Quellen</a>.</p>
      <p>Kartendaten © OpenStreetMap-Mitwirkende (ODbL). Wetterdaten von Open-Meteo.com. Kartenbibliothek Leaflet (BSD-2), QR-Code mit qrcode-generator (MIT), Schriften Inter und Barlow Semi Condensed (SIL OFL), Fußgänger-Symbol aus Material Icons (Apache 2.0).</p>
    </main>
  );
}
