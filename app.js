// Cofour, het overzicht van de kluis: leest taken.md, agenda.md en de lijst met mensen
// uit de Copain-repo via de API van GitHub, en toont ze als
// takenlijst en kalender. Een taak afvinken schrijft terug naar taken.md.
//
// Een toestel kan meer dan één repo lezen: hoogstens één eigen kluis (met
// mensen/, zoals Copain) en gedeelde repo's met alleen agenda.md en taken.md.
// Welke, zoekt de app zelf bij de sleutel (zie zoekRepos) en bewaart ze op het
// toestel. De paden van de eigen kluis staan zonder voorvoegsel, zoals altijd;
// die van een gedeelde repo met "eigenaar/repo:" ervoor, zoals
// "Voorbeeld/samen:agenda.md". Zo blijven de items, de kopie en de wachtrij
// per bestand gescheiden.

// Een toestel dat nog niet weet welke repo's het leest, leest dit, zoals vroeger.
const STANDAARD_KLUIS = { eigenaar: "Het-BS", repo: "Copain", tak: "main" };
const KLUIZEN_OPSLAG = "cofour.kluizen";

let KLUIS = STANDAARD_KLUIS; // de eigen kluis, of null als het toestel er geen heeft
let GEDEELD = []; // de gedeelde repo's: [{ eigenaar, repo, tak }]

// De app heette eerst Overzicht. De namen in de opslag blijven, anders is de
// sleutel op elk toestel weg.
const SLEUTEL_OPSLAG = "overzicht.sleutel";
// Wanneer de sleutel vervalt (JJJJ-MM-DD), zelf ingevuld of van GitHub.
const VERVAL_OPSLAG = "overzicht.sleutel-vervalt";
const VERVAL_WAARSCHUW = 7; // zoveel dagen vooraf waarschuwt de app
// Een kopie van wat laatst gelezen werd, om zonder bereik te kunnen openen.
const KOPIE_OPSLAG = "overzicht.kopie";

const CATEGORIEEN = ["Paesmans", "BNS", "Persoonlijk"];
// Een taak in een gedeelde repo krijgt altijd deze categorie: daar horen
// Paesmans, BNS en Persoonlijk niet. Zo blijft [cat:: ] er, zoals in de kluis.
const CATEGORIE_SAMEN = "Samen";

// Een taak of belofte ligt stil als de nieuwste datum in haar blok minstens
// zoveel dagen oud is.
const STIL_NA = 14;

const el = (id) => document.getElementById(id);

const stand = {
  items: [],
  uitKopie: false, // true als wat er staat uit de kopie op het toestel komt
  tegel: null, // "te-laat" | "vandaag" | "week" | "afspraken"
  categorie: "alle",
  persoon: "alle",
  maand: null, // Date op de eerste van de maand
  gekozenDag: null, // "JJJJ-MM-DD"
  mensen: new Set(),
  personen: new Map(), // bestandsnaam → { titel, voornaam, aliassen }
  boom: null, // belofte op de lijst met bestanden in de kluis
  gezien: new Map(), // bestandsnaam → belofte op { opname, dagboek }
  bestanden: new Map(), // pad → belofte op de tekst, voor wat lui gelezen wordt
  werklijst: null, // kopjes uit paesmans/bns-werklijst.md
  werklijstOpen: new Set(),
  bronnen: new Map(), // pad → tekst van taken.md, agenda.md en mensen/, om in te zoeken, met wat wacht
  echt: new Map(), // pad → dezelfde tekst zoals GitHub ze heeft, zonder wat wacht
  zoek: "",
  geladen: false, // true zodra er iets gelezen is (of uit de kopie komt)
  onleesbaar: [], // gedeelde repo's die bij het laatste lezen niet lukten: [{ id, fout }]
};

// Na het schrijven: wat er in een bestand staat, opnieuw lezen. `markdown` is
// wat GitHub heeft (net gelezen of net weggeschreven); wat nog in de wachtrij
// staat voor dat bestand, komt erbovenop, zodat het ook in de lijsten staat.
// Die items krijgen opToestel: ze staan nog niet in de kluis.
function vervangNa(pad, markdown) {
  stand.echt.set(pad, markdown);
  const getoond = metWachtrij(pad, markdown);
  stand.bronnen.set(pad, getoond);
  const nieuw = leesBestand(pad, getoond);
  if (getoond !== markdown) {
    const echt = new Set(leesBestand(pad, markdown).map(itemSleutel));
    for (const i of nieuw) if (!echt.has(itemSleutel(i))) i.opToestel = true;
  }
  stand.items = [...stand.items.filter((i) => !hoortBij(i, pad)), ...nieuw];
}

const vervangTaken = (markdown) => vervangNa("taken.md", markdown);
const vervangAfspraken = (markdown) => vervangNa("agenda.md", markdown);
const vervangBeloftes = (bestand, markdown) => vervangNa(`mensen/${bestand}.md`, markdown);

function leesBestand(pad, markdown) {
  const binnen = deelPad(pad).pad;
  if (binnen === "taken.md") return leesLijst(markdown, "taak", stand.mensen, pad);
  if (binnen === "agenda.md") return leesLijst(markdown, "afspraak", stand.mensen, pad);
  const bestand = pad.replace(/^mensen\//, "").replace(/\.md$/, "");
  return [...leesBeloftes(markdown, bestand, stand.mensen), ...leesVragen(markdown, bestand, stand.mensen)];
}

function hoortBij(i, pad) {
  const binnen = deelPad(pad).pad;
  if (binnen === "taken.md" || binnen === "agenda.md") return i.pad === pad;
  return (i.bron === "belofte" || i.bron === "vraag") && `mensen/${i.bij}.md` === pad;
}

// --- welke repo's dit toestel leest -------------------------------------------------

const repoId = (r) => `${r.eigenaar}/${r.repo}`;

// Het pad van een bestand in een gedeelde repo, of in de eigen kluis als
// `waar` leeg is.
function padIn(waar, bestand) {
  return waar ? `${waar}:${bestand}` : bestand;
}

// Splitst een pad in de repo en het pad in die repo. `gedeeld` is de gedeelde
// repo, of null voor de eigen kluis. `repo` is null als dit toestel die repo
// (niet meer) leest.
function deelPad(pad) {
  const m = /^([\w.-]+\/[\w.-]+):(.+)$/.exec(pad || "");
  if (!m) return { repo: KLUIS, pad, gedeeld: null };
  const gedeeld = GEDEELD.find((g) => repoId(g) === m[1]) || null;
  return { repo: gedeeld, pad: m[2], gedeeld, id: m[1] };
}

// De repo van een pad, of een fout als dit toestel ze niet leest.
function repoVan(pad) {
  const d = deelPad(pad);
  if (d.repo) return d;
  throw new Error(d.id ? `Dit toestel leest ${d.id} niet meer. Er is niets weggeschreven.`
    : "Dit toestel heeft geen eigen kluis, alleen een gedeelde agenda. Er is niets weggeschreven.");
}

// Zoals het in een zin staat: "agenda.md" of "agenda.md in samen".
function padInZin(pad) {
  const d = deelPad(pad);
  return d.gedeeld || d.id ? `${d.pad} in ${d.gedeeld ? d.gedeeld.repo : d.id}` : pad;
}

// Waar iets nieuws standaard komt: in de eigen kluis, of zonder eigen kluis in
// de eerste gedeelde repo.
function standaardWaar() {
  return KLUIS || !GEDEELD.length ? "" : repoId(GEDEELD[0]);
}

// De naam van een gedeelde repo zoals ze in een zin staat.
function waarNaam(waar) {
  const g = GEDEELD.find((r) => repoId(r) === waar);
  return g ? g.repo : waar;
}

// " in samen" achter een melding, als er ook een eigen kluis is om het mee te
// verwarren; anders niets.
function inWaar(waar) {
  return waar && KLUIS ? ` in ${waarNaam(waar)}` : "";
}

// Vult de keuze "Waar" in een formulier. Met maar één plek blijft ze verborgen.
function vulWaar(id, waar) {
  const keuzes = [...(KLUIS ? [["", `Mijn kluis (${KLUIS.repo})`]] : []),
    ...GEDEELD.map((g) => [repoId(g), `Samen (${g.repo})`])];
  const veld = el(id);
  veld.innerHTML = keuzes.map(([w, naam]) => `<option value="${ontsnap(w)}">${ontsnap(naam)}</option>`).join("");
  veld.value = keuzes.some(([w]) => w === waar) ? waar : (keuzes[0] || [""])[0];
  const enkel = keuzes.length <= 1;
  veld.hidden = enkel;
  const label = document.querySelector(`label[for="${id}"]`);
  if (label) label.hidden = enkel;
}

// Wat er in de opslag staat: { kluis: {eigenaar, repo, tak} | null, gedeeld: [...] },
// of null als de app het nog niet weet.
function leesKluizen() {
  try {
    const k = JSON.parse(localStorage.getItem(KLUIZEN_OPSLAG) || "null");
    if (!k || !Array.isArray(k.gedeeld) || (!k.kluis && !k.gedeeld.length)) return null;
    const goed = (r) => r && /^[\w.-]+$/.test(r.eigenaar) && /^[\w.-]+$/.test(r.repo) && /^[\w./-]+$/.test(r.tak || "");
    if (k.kluis && !goed(k.kluis)) return null;
    if (!k.gedeeld.every(goed)) return null;
    return k;
  } catch {
    return null;
  }
}

function bewaarKluizen(k) {
  try {
    if (k) localStorage.setItem(KLUIZEN_OPSLAG, JSON.stringify(k));
    else localStorage.removeItem(KLUIZEN_OPSLAG);
  } catch { /* niets aan te doen */ }
}

// Zet wat het toestel leest. Zonder iets bewaard: de eigen kluis van vroeger.
function zetKluizen(k) {
  const neem = (r) => ({ eigenaar: r.eigenaar, repo: r.repo, tak: r.tak || "main" });
  KLUIS = k ? (k.kluis ? neem(k.kluis) : null) : STANDAARD_KLUIS;
  GEDEELD = k ? k.gedeeld.map(neem) : [];
}

// Wat voor repo het is, uit de bestanden bovenaan: een eigen kluis heeft
// mensen/ en taken.md; een gedeelde repo agenda.md of taken.md, zonder mensen/.
// Anders null: dan leest de app ze niet.
function herkenRepo(bestanden) {
  const naam = (n, soort) => bestanden.some((b) => b.name === n && b.type === soort);
  if (naam("mensen", "dir") && naam("taken.md", "file")) return "kluis";
  if (naam("agenda.md", "file") || naam("taken.md", "file")) return "gedeeld";
  return null;
}

// Uit de gevonden repo's: de eerste eigen kluis, en de gedeelde. Een tweede
// eigen kluis leest de app niet. Geeft null als er niets bij was.
function kiesKluizen(gevonden) {
  const kluis = gevonden.find((r) => r.soort === "kluis") || null;
  const gedeeld = gevonden.filter((r) => r.soort === "gedeeld");
  if (!kluis && !gedeeld.length) return null;
  const neem = ({ eigenaar, repo, tak }) => ({ eigenaar, repo, tak });
  return { kluis: kluis && neem(kluis), gedeeld: gedeeld.map(neem) };
}

// Vraagt GitHub welke repo's de sleutel kan lezen en beschrijven. Een
// fijnmazige sleutel ziet alleen de repo's die erbij aangevinkt zijn. Alleen
// privé-repo's tellen: de gegevens horen nooit in een openbare repo.
async function zoekRepos(sleutel) {
  const antwoord = await haal("https://api.github.com/user/repos?per_page=100&sort=full_name",
    { headers: koppen(sleutel), cache: "no-store" });
  if (antwoord.status === 401) {
    const fout = new Error("De sleutel wordt niet aanvaard. Is hij verlopen?");
    fout.sleutel = true;
    throw fout;
  }
  if (!antwoord.ok) throw new Error(`GitHub gaf de lijst met repo's niet (${antwoord.status}).`);
  const lijst = (await antwoord.json()).filter((r) => r.private && r.permissions && r.permissions.push).slice(0, 20);
  const gevonden = await Promise.all(lijst.map(async (r) => {
    const tak = r.default_branch || "main";
    const a = await haal(`https://api.github.com/repos/${r.full_name}/contents/?ref=${encodeURIComponent(tak)}`,
      { headers: koppen(sleutel), cache: "no-store" });
    if (!a.ok) return null;
    const soort = herkenRepo(await a.json());
    return soort && { eigenaar: r.owner.login, repo: r.name, tak, soort };
  }));
  return kiesKluizen(gevonden.filter(Boolean));
}

// "Copain (eigen kluis) en samen (gedeeld)", voor onderaan de app.
function kluizenInZin() {
  const delen = [...(KLUIS ? [`${KLUIS.repo} (eigen kluis)`] : []), ...GEDEELD.map((g) => `${g.repo} (gedeeld)`)];
  return delen.length > 1 ? `${delen.slice(0, -1).join(", ")} en ${delen[delen.length - 1]}` : delen[0] || "";
}

// Een repo uit een veld: "eigenaar/repo", ook geplakt als adres van GitHub.
function leesRepoVeld(tekst) {
  const m = /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec((tekst || "").trim());
  return m ? { eigenaar: m[1], repo: m[2], tak: "main" } : null;
}

// Wat aan een item verandert door een wijziging die wacht: een nieuw blok,
// een ✅, een andere datum of een notitie erbij.
function itemSleutel(i) {
  return JSON.stringify([i.eersteRegel, i.tekst, i.termijn, Boolean(i.af), (i.notities || []).length]);
}

// De wijzigingen die nog wachten voor dit bestand, in volgorde, op de tekst.
// Past er een niet meer (de taak is intussen weg), dan wordt ze overgeslagen:
// bij het wegschrijven blijft ze met de reden in de wachtrij staan.
function metWachtrij(pad, markdown) {
  let tekst = markdown;
  for (const o of leesWachtrij()) {
    if (o.fout || o.pad !== pad || !WACHT_BEWERKINGEN[o.soort]) continue;
    try { tekst = WACHT_BEWERKINGEN[o.soort](tekst, o.args); } catch { /* overslaan */ }
  }
  return tekst;
}

// Na een verandering in de wachtrij zelf: de bestanden die ze raakt, opnieuw.
function toonMetWachtrij(paden) {
  if (!stand.geladen) return;
  for (const pad of new Set(paden)) if (stand.echt.has(pad)) vervangNa(pad, stand.echt.get(pad));
}

function zoekItem(pad, regelnummer) {
  return stand.items.findIndex((i) => i.pad === pad && i.regelnummer === regelnummer);
}

// --- sleutel op dit toestel ---------------------------------------------

function leesSleutel() {
  try {
    return localStorage.getItem(SLEUTEL_OPSLAG) || "";
  } catch {
    return "";
  }
}

function bewaarSleutel(sleutel) {
  try {
    localStorage.setItem(SLEUTEL_OPSLAG, sleutel);
    return true;
  } catch {
    return false;
  }
}

function vergeetSleutel() {
  try {
    localStorage.removeItem(SLEUTEL_OPSLAG);
    localStorage.removeItem(VERVAL_OPSLAG);
    localStorage.removeItem(KOPIE_OPSLAG);
    localStorage.removeItem(WACHTRIJ_OPSLAG);
    localStorage.removeItem(GEDACHTE_KLAD);
    localStorage.removeItem(KLUIZEN_OPSLAG);
  } catch {
    // niets aan te doen
  }
}

// --- wanneer de sleutel vervalt -----------------------------------------

function leesVervaldatum() {
  try {
    const datum = localStorage.getItem(VERVAL_OPSLAG) || "";
    return /^\d{4}-\d{2}-\d{2}$/.test(datum) ? datum : "";
  } catch {
    return "";
  }
}

function bewaarVervaldatum(datum) {
  try {
    if (/^\d{4}-\d{2}-\d{2}$/.test(datum || "")) localStorage.setItem(VERVAL_OPSLAG, datum);
    else localStorage.removeItem(VERVAL_OPSLAG);
  } catch { /* niets aan te doen */ }
}

// GitHub zet bij een fijnmazige sleutel de kop
// "github-authentication-token-expiration: 2027-03-19 12:00:00 UTC" op elk
// antwoord. Of een webpagina die mag lezen, hangt af van GitHub; lukt het,
// dan vult de app de datum zelf in.
function leesVervalKop(tekst) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec((tekst || "").trim());
  return m ? m[1] : "";
}

function merkVervaldatum(antwoord) {
  try {
    const datum = leesVervalKop(antwoord.headers.get("github-authentication-token-expiration"));
    if (datum && datum !== leesVervaldatum()) bewaarVervaldatum(datum);
  } catch { /* niets aan te doen */ }
}

// De waarschuwing bovenaan, of "" als het nog niet dringend is.
function sleutelWaarschuwing(vervalt) {
  if (!vervalt) return "";
  const dagen = dagenTot(vervalt);
  if (dagen > VERVAL_WAARSCHUW) return "";
  const wanneer = `${korteDatum(vervalt)}`;
  if (dagen < 0) return `De sleutel op dit toestel is vervallen op ${wanneer}.`;
  if (dagen === 0) return `De sleutel op dit toestel vervalt vandaag.`;
  if (dagen === 1) return `De sleutel op dit toestel vervalt morgen (${wanneer}).`;
  return `De sleutel op dit toestel vervalt over ${dagen} dagen (${wanneer}).`;
}

function toonSleutelStand() {
  const heeftSleutel = Boolean(leesSleutel());
  const vervalt = heeftSleutel ? leesVervaldatum() : "";
  const waarschuwing = heeftSleutel ? sleutelWaarschuwing(vervalt) : "";
  const vak = el("sleutel-waarschuwing");
  vak.hidden = !waarschuwing;
  vak.classList.toggle("dringend", Boolean(waarschuwing) && dagenTot(vervalt) <= 1);
  vak.innerHTML = waarschuwing ? `${ontsnap(waarschuwing)} Maak op GitHub een nieuwe aan (zie "Sleutel" in de LEESMIJ) en ` +
    `<button type="button" class="knop-link" data-nieuwe-sleutel>plak ze hier</button>.` : "";
  const info = el("sleutel-info");
  info.hidden = !heeftSleutel;
  info.innerHTML = !heeftSleutel ? "" : (vervalt
    ? `De sleutel vervalt op ${ontsnap(korteDatum(vervalt))}. <button type="button" class="knop-link" data-verval-wijzig>Wijzigen</button>`
    : `Wanneer de sleutel vervalt, weet de app niet. <button type="button" class="knop-link" data-verval-wijzig>Invullen</button>`) +
    ` · <button type="button" class="knop-link" data-nieuwe-sleutel>Nieuwe sleutel plakken</button>` +
    `<br>Leest ${ontsnap(kluizenInZin())}. <button type="button" class="knop-link" data-repos-zoek>Opnieuw zoeken</button>` +
    ` · <button type="button" class="knop-link" data-repos-wijzig>Zelf invullen</button>`;
}

// --- kopie op dit toestel ------------------------------------------------

// Wat leesAlles() gaf, met het moment. Past het niet in de opslag van de
// browser, dan geen kopie: liever geen dan een oude.
function bewaarKopie(gelezen, moment) {
  try {
    localStorage.setItem(KOPIE_OPSLAG, JSON.stringify({ moment: moment.toISOString(), gelezen }));
  } catch {
    try { localStorage.removeItem(KOPIE_OPSLAG); } catch { /* niets aan te doen */ }
  }
}

function wisKopie() {
  try { localStorage.removeItem(KOPIE_OPSLAG); } catch { /* niets aan te doen */ }
}

function leesKopie() {
  try {
    const kopie = JSON.parse(localStorage.getItem(KOPIE_OPSLAG) || "null");
    const g = kopie && kopie.gelezen;
    const eigen = g && typeof g.taken === "string" && Array.isArray(g.mensen);
    const gedeeld = g && Array.isArray(g.gedeeld) && g.gedeeld.length;
    if (!eigen && !gedeeld) return null;
    return { moment: new Date(kopie.moment), gelezen: kopie.gelezen };
  } catch {
    return null;
  }
}

// "vandaag om 08:14", "gisteren om 21:04" of "dinsdag 15/12 om 17:30".
function wanneerGelezen(moment) {
  const tijd = `${String(moment.getHours()).padStart(2, "0")}:${String(moment.getMinutes()).padStart(2, "0")}`;
  const dagen = Math.round((vandaag() - new Date(moment.getFullYear(), moment.getMonth(), moment.getDate())) / 86400000);
  if (dagen === 0) return `vandaag om ${tijd}`;
  if (dagen === 1) return `gisteren om ${tijd}`;
  const dag = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"][moment.getDay()];
  return `${dag} ${moment.getDate()}/${moment.getMonth() + 1} om ${tijd}`;
}

// --- GitHub ----------------------------------------------------------------

async function vraagGitHub(pad, sleutel, soort) {
  const { repo } = repoVan(pad);
  const url = `${apiUrl(pad)}?ref=${encodeURIComponent(repo.tak)}`;
  const antwoord = await haal(url, {
    headers: {
      Accept: soort === "map" ? "application/vnd.github+json" : "application/vnd.github.raw+json",
      Authorization: `Bearer ${sleutel}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  });
  if (antwoord.status === 401) {
    const fout = new Error("De sleutel wordt niet aanvaard. Is hij verlopen?");
    fout.sleutel = true;
    throw fout;
  }
  if (antwoord.status === 403 || antwoord.status === 404) {
    const fout = new Error(
      `Geen toegang tot ${padInZin(pad)}. Heeft de sleutel toegang tot de inhoud van ${repo.repo}?`
    );
    // Een 403 kan ook "te veel aanvragen" zijn; dat is geen geweigerde toegang.
    fout.toegang = antwoord.status === 404 || antwoord.headers.get("x-ratelimit-remaining") !== "0";
    // Een bestand dat er niet is, geeft ook 404, net als een repo zonder toegang.
    fout.ontbreekt = antwoord.status === 404;
    throw fout;
  }
  if (!antwoord.ok) {
    throw new Error(`GitHub antwoordde met ${antwoord.status}.`);
  }
  return soort === "map" ? antwoord.json() : antwoord.text();
}

// Wat de app bij het openen leest. Geeft { taken, agenda, mensen, werklijst,
// meldingen, gedeeld }: de eerste vijf uit de eigen kluis (null zonder eigen
// kluis), mensen is een lijst [naam, tekst of null], werklijst kan null zijn.
// gedeeld is een lijst { id, taken, agenda } per gedeelde repo, of { id, fout }
// als die niet te lezen was; een bestand dat er niet is, wordt "".
//
// De eigen kluis en de gedeelde repo's in twee aparte aanvragen, tegelijk:
// een gedeelde repo die niet lukt (de sleutel mag er niet in, ze is leeg of
// weg), mag het lezen van de eigen kluis nooit doen mislukken.
async function leesAlles(sleutel) {
  const gedeeld = GEDEELD.length ? leesGedeeld(sleutel) : Promise.resolve([]);
  gedeeld.catch(() => { /* wordt hieronder afgehandeld */ });
  let eigen = GEEN_EIGEN;
  if (KLUIS) {
    try {
      eigen = await leesAllesInEens(sleutel);
    } catch (fout) {
      // Geen bereik: de oude weg zou alleen langer op hetzelfde wachten.
      if (fout.sleutel || fout.toegang || fout.netwerk) throw fout;
      eigen = await leesAllesLos(sleutel);
    }
  }
  const gelezen = { ...eigen, gedeeld: await gedeeld };
  // Zonder eigen kluis en zonder één gedeelde repo die lukte: geweigerd.
  if (!KLUIS && gelezen.gedeeld.every((g) => g.fout)) {
    const fout = new Error(gelezen.gedeeld[0].fout);
    fout.toegang = true;
    throw fout;
  }
  return gelezen;
}

const GEEN_EIGEN = { taken: null, agenda: null, mensen: [], werklijst: null, meldingen: null };

// Een tekenreeks voor in een GraphQL-vraag. De namen van repo's en takken
// bevatten alleen letters, cijfers, punten, streepjes en schuine strepen.
const gqlTekst = (t) => JSON.stringify(String(t));

// De eigen kluis in één aanvraag aan de GraphQL-API, in plaats van één per bestand.
async function leesAllesInEens(sleutel) {
  const blob = "... on Blob { text isTruncated isBinary }";
  const vraag = `query($eigenaar: String!, $repo: String!, $taken: String!, $agenda: String!, $mensen: String!, $werklijst: String!, $meldingen: String!) {
    repository(owner: $eigenaar, name: $repo) {
      meldingen: object(expression: $meldingen) { ${blob} }
      taken: object(expression: $taken) { ${blob} }
      agenda: object(expression: $agenda) { ${blob} }
      werklijst: object(expression: $werklijst) { ${blob} }
      mensen: object(expression: $mensen) { ... on Tree { entries { name type object { ${blob} } } } }
    }
  }`;
  const t = KLUIS.tak;
  const antwoord = await haal("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${sleutel}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: vraag,
      variables: {
        eigenaar: KLUIS.eigenaar, repo: KLUIS.repo, taken: `${t}:taken.md`, agenda: `${t}:agenda.md`,
        mensen: `${t}:mensen`, werklijst: `${t}:paesmans/bns-werklijst.md`, meldingen: `${t}:${MELDINGEN}`,
      },
    }),
    cache: "no-store",
  });
  if (antwoord.status === 401) {
    const fout = new Error("De sleutel wordt niet aanvaard. Is hij verlopen?");
    fout.sleutel = true;
    throw fout;
  }
  if (!antwoord.ok) throw new Error(`GraphQL antwoordde met ${antwoord.status}.`);
  const { data, errors } = await antwoord.json();
  const repo = data && data.repository;
  if (!repo || (errors && errors.length)) throw new Error("GraphQL gaf geen antwoord.");

  // Een te groot of binair bestand komt zonder volledige tekst: dat lezen we apart.
  const tekst = (obj, pad) =>
    !obj ? null : obj.isTruncated || obj.isBinary || obj.text == null ? vraagGitHub(pad, sleutel) : obj.text;
  if (!repo.taken || !repo.agenda || !repo.mensen || !repo.mensen.entries) {
    throw new Error("GraphQL vond niet alles.");
  }
  const mensen = repo.mensen.entries
    .filter((b) => b.type === "blob" && b.name.endsWith(".md") && b.name !== "index.md")
    .map((b) => {
      const naam = b.name.slice(0, -3);
      return Promise.resolve(tekst(b.object, `mensen/${b.name}`)).then((x) => [naam, x]).catch(() => [naam, null]);
    });
  const [taken, agenda, werklijst, notities, meldingen] = await Promise.all([
    tekst(repo.taken, "taken.md"),
    tekst(repo.agenda, "agenda.md"),
    Promise.resolve(tekst(repo.werklijst, "paesmans/bns-werklijst.md")).catch(() => null),
    Promise.all(mensen),
    Promise.resolve(tekst(repo.meldingen, MELDINGEN)).catch(() => null),
  ]);
  return { taken, agenda, mensen: notities, werklijst, meldingen };
}

// De gedeelde repo's samen in één aanvraag. Lukt die niet, of komt een repo
// niet mee, dan die repo bestand per bestand. Alleen een weggevallen
// verbinding of een geweigerde sleutel gaat verder als fout.
async function leesGedeeld(sleutel) {
  const blob = "... on Blob { text isTruncated isBinary }";
  const vraag = GEDEELD.map((g, n) => `g${n}: repository(owner: ${gqlTekst(g.eigenaar)}, name: ${gqlTekst(g.repo)}) {
      taken: object(expression: ${gqlTekst(`${g.tak}:taken.md`)}) { ${blob} }
      agenda: object(expression: ${gqlTekst(`${g.tak}:agenda.md`)}) { ${blob} }
    }`).join("\n");
  let data = {};
  try {
    const antwoord = await haal("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${sleutel}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: `query {\n${vraag}\n}` }),
      cache: "no-store",
    });
    if (antwoord.status === 401) {
      const fout = new Error("De sleutel wordt niet aanvaard. Is hij verlopen?");
      fout.sleutel = true;
      throw fout;
    }
    if (antwoord.ok) data = (await antwoord.json()).data || {};
  } catch (fout) {
    if (fout.netwerk || fout.sleutel) throw fout;
  }
  const volledig = (obj) => !obj || (!obj.isTruncated && !obj.isBinary && obj.text != null);
  return Promise.all(GEDEELD.map((g, n) => {
    const r = data[`g${n}`];
    if (!r || !volledig(r.taken) || !volledig(r.agenda)) return leesGedeeldLos(g, sleutel);
    return { id: repoId(g), taken: r.taken ? r.taken.text : "", agenda: r.agenda ? r.agenda.text : "" };
  }));
}

// Een gedeelde repo bestand per bestand. Ontbreekt een bestand, dan is het leeg.
async function leesGedeeldLos(g, sleutel) {
  const id = repoId(g);
  let ontbreekt = 0;
  const lees = (bestand) => vraagGitHub(padIn(id, bestand), sleutel).catch((fout) => {
    if (!fout.ontbreekt) throw fout;
    ontbreekt++;
    return "";
  });
  try {
    const [taken, agenda] = await Promise.all([lees("taken.md"), lees("agenda.md")]);
    // Allebei 404: dan is het de repo zelf die ontbreekt of niet mag.
    if (ontbreekt === 2) return { id, fout: `Geen toegang tot ${g.repo}. Heeft de sleutel toegang tot de inhoud ervan?` };
    return { id, taken, agenda };
  } catch (fout) {
    if (fout.netwerk || fout.sleutel) throw fout;
    return { id, fout: fout.message };
  }
}

// De oude weg: eerst taken, agenda en de lijst met mensen, dan elke notitie apart.
async function leesAllesLos(sleutel) {
  const [taken, agenda, map] = await Promise.all([
    vraagGitHub("taken.md", sleutel),
    vraagGitHub("agenda.md", sleutel),
    vraagGitHub("mensen", sleutel, "map"),
  ]);
  const namen = map.filter((b) => b.name.endsWith(".md") && b.name !== "index.md").map((b) => b.name.slice(0, -3));
  const [mensen, werklijst, meldingen] = await Promise.all([
    Promise.all(namen.map((naam) =>
      vraagGitHub(`mensen/${naam}.md`, sleutel).then((t) => [naam, t]).catch(() => [naam, null]))),
    vraagGitHub("paesmans/bns-werklijst.md", sleutel).catch(() => null),
    vraagGitHub(MELDINGEN, sleutel).catch(() => null),
  ]);
  return { taken, agenda, mensen, werklijst, meldingen };
}

// --- schrijven in de kluis ---------------------------------------------------

function naarBase64(tekst) {
  let binair = "";
  new TextEncoder().encode(tekst).forEach((b) => (binair += String.fromCharCode(b)));
  return btoa(binair);
}

function vanBase64(base64) {
  const binair = atob(base64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(binair, (t) => t.charCodeAt(0)));
}

function apiUrl(pad) {
  const { repo, pad: binnen } = repoVan(pad);
  return `https://api.github.com/repos/${repo.eigenaar}/${repo.repo}` +
    `/contents/${binnen.split("/").map(encodeURIComponent).join("/")}`;
}

function koppen(sleutel) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${sleutel}`,
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

// fetch, maar een mislukte verbinding wordt een fout met .netwerk, zodat de
// wachtrij ze herkent en ze niet verwart met een fout in de app.
async function haal(url, opties) {
  try {
    const antwoord = await fetch(url, opties);
    merkVervaldatum(antwoord);
    return antwoord;
  } catch {
    const fout = new Error("Geen verbinding met GitHub.");
    fout.netwerk = true;
    throw fout;
  }
}

const SCHRIJF_POGINGEN = 3;

// Een korte vingerafdruk van een tekst (FNV-1a, met de lengte erbij), om na te
// gaan of een bestand nog precies is wat de app schreef.
function vingerafdruk(tekst) {
  let h = 0x811c9dc5;
  for (let i = 0; i < tekst.length; i++) {
    h ^= tekst.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${tekst.length}-${h.toString(16)}`;
}

// Alle schrijfwerk in de kluis gaat hierdoor. Leest het bestand vers van main,
// laat wijzig() de tekst aanpassen en schrijft het terug met de sha van die
// versie. Veranderde het intussen (in Obsidian, door obsidian-git of een
// ander toestel), dan weigert GitHub, en begint het opnieuw vanaf de nieuwe
// versie, na een korte pauze, tot SCHRIJF_POGINGEN keer. Geeft de nieuwe tekst.
//
// Bestaat het bestand niet, dan is dat een fout, tenzij er `alsNieuw` is: dan
// krijgt wijzig() die tekst om mee te beginnen. Met `alleenNieuw` mag het
// bestand nog niet bestaan; een bestaand bestand wordt nooit overschreven.
//
// Valt de verbinding weg tijdens het schrijven zelf, dan weet de app niet of
// GitHub het nog kreeg. De fout krijgt dan `onzeker`: de sha waarop geschreven
// werd en een vingerafdruk van de nieuwe tekst. Wie het later opnieuw probeert,
// geeft dat mee: staat het bestand nog op die sha, dan kwam het niet aan en
// gaat het gewoon; staat de nieuwe tekst er al, dan kwam het wel aan en wordt er
// niets meer geschreven; en anders zegt de app het, in plaats van het een
// tweede keer te doen.
async function wijzigBestand(pad, sleutel, bericht, wijzig, { alsNieuw = null, alleenNieuw = false, onzeker = null } = {}) {
  if (alleenNieuw && alsNieuw === null) alsNieuw = "";
  const { repo } = repoVan(pad);
  for (let poging = 1; poging <= SCHRIJF_POGINGEN; poging++) {
    const lees = await haal(`${apiUrl(pad)}?ref=${encodeURIComponent(repo.tak)}`, { headers: koppen(sleutel), cache: "no-store" });
    let inhoud = alsNieuw;
    let sha = null;
    if (lees.ok) {
      if (alleenNieuw) throw new Error(`${pad} bestaat al. Er is niets weggeschreven.`);
      const bestand = await lees.json();
      inhoud = vanBase64(bestand.content);
      sha = bestand.sha;
    } else if (lees.status === 401) {
      throw new Error("De sleutel wordt niet aanvaard. Is hij verlopen?");
    } else if (lees.status !== 404 || alsNieuw === null) {
      throw new Error(`${pad} kon niet gelezen worden (${lees.status}).`);
    }
    if (onzeker && sha !== onzeker.sha) {
      if (vingerafdruk(inhoud) === onzeker.afdruk) return inhoud;
      throw new Error(`Niet zeker of dit al in ${pad} staat: de verbinding viel weg tijdens het schrijven, ` +
        "en het bestand veranderde sindsdien. Kijk het na; staat het er niet, gooi dit weg en doe het opnieuw.");
    }
    onzeker = null; // op deze sha kwam het niet aan; een botsing hierna is van een ander

    const nieuw = wijzig(inhoud);
    let schrijf;
    try {
      schrijf = await haal(apiUrl(pad), {
        method: "PUT",
        headers: koppen(sleutel),
        body: JSON.stringify({ message: bericht, content: naarBase64(nieuw), ...(sha ? { sha } : {}), branch: repo.tak }),
      });
    } catch (fout) {
      fout.onzeker = { sha, afdruk: vingerafdruk(nieuw) };
      throw fout;
    }
    if (schrijf.ok) return nieuw;
    if (schrijf.status === 409 || schrijf.status === 422) {
      // Zonder sha betekent een weigering dat het bestand er intussen wel is.
      if (alleenNieuw) throw new Error(`${pad} bestaat al. Er is niets weggeschreven.`);
      if (poging < SCHRIJF_POGINGEN) await new Promise((klaar) => setTimeout(klaar, 400 * poging));
      continue;
    }
    if (schrijf.status === 401) throw new Error("De sleutel wordt niet aanvaard. Is hij verlopen?");
    if (schrijf.status === 403 || schrijf.status === 404) {
      throw new Error(`De sleutel mag niet schrijven. Zet Contents op "Read and write" voor ${repo.repo}.`);
    }
    throw new Error(`GitHub weigerde het schrijven (${schrijf.status}).`);
  }
  throw new Error(`${pad} veranderde net een paar keer na elkaar. Vernieuw en probeer opnieuw.`);
}

// Een notitie onder een taak: een ingesprongen opsomming die begint met
// "Notitie" en een datum. Wat er dieper onder ingesprongen staat, hoort erbij.
const NOTITIE = /^\s+- Notitie (\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?), via de app: ?(.*)$/;

// Een commentaar op één ingesprongen regel in een blok, zoals een notitie die
// in de app weggehaald werd. Het hoort bij het blok, maar niet bij de tekst.
const COMMENTAAR = /^\s+<!--.*-->\s*$/;

// Waar de tekst van de taak ophoudt en de notities (of commentaren) beginnen.
function eindeTaaktekst(regels, begin, einde) {
  for (let i = begin + 1; i < einde; i++) if (NOTITIE.test(regels[i]) || COMMENTAAR.test(regels[i])) return i;
  return einde;
}

// Zoekt het blok van een taak: de eerste regel en de ingesprongen regels erna.
// Eerst op het regelnummer van toen het gelezen werd; is het blad intussen
// verschoven, dan op de tekst van de eerste regel, maar alleen als die uniek is.
function zoekBlok(regels, eersteRegel, regelnummer) {
  let begin = regels[regelnummer - 1] === eersteRegel ? regelnummer - 1 : -1;
  if (begin === -1) {
    const treffers = regels.map((r, i) => (r === eersteRegel ? i : -1)).filter((i) => i !== -1);
    if (treffers.length !== 1) throw new Error("Dat vinkje staat niet meer zo in het bestand. Vernieuw eerst.");
    begin = treffers[0];
  }
  let einde = begin + 1;
  while (einde < regels.length && /^\s+\S/.test(regels[einde])) einde++;
  return [begin, einde];
}

// "- [ ]" wordt "- [x]", en vlak voor [cat:: …] komt "✅ JJJJ-MM-DD". Zo ziet
// `sessie` dat de taak in de app afgewerkt is en haalt hij ze later weg.
// Een belofte heeft geen [cat:: ]: daar komt het teken vlak voor [due:: ], of
// anders op het einde van haar tekst. Ze blijft in de persoonsnotitie staan.
function vinkAf(markdown, eersteRegel, regelnummer, datum, patronen = [/\[cat::/, /\[due::/]) {
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  regels[begin] = regels[begin].replace(/^- \[ \] /, "- [x] ");
  const teken = `✅ ${datum}`;
  const tot = eindeTaaktekst(regels, begin, einde);
  const plek = patronen.map((patroon) => {
    for (let i = begin; i < tot; i++) if (patroon.test(regels[i])) return [i, patroon];
    return null;
  }).find(Boolean);
  if (plek) {
    const [i, patroon] = plek;
    regels[i] = regels[i].replace(patroon, (gevonden) => `${teken} ${gevonden}`);
  } else {
    regels[tot - 1] = regels[tot - 1].replace(/\s*$/, ` ${teken}`);
  }
  return { tekst: regels.join("\n"), eersteRegel: regels[begin], regelnummer: begin + 1 };
}

function maakOngedaan(markdown, eersteRegel, regelnummer) {
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  regels[begin] = regels[begin].replace(/^- \[[xX]\] /, "- [ ] ");
  for (let i = begin; i < eindeTaaktekst(regels, begin, einde); i++) {
    const zonder = regels[i].replace(/ ?✅ \d{4}-\d{2}-\d{2}/, "");
    if (zonder !== regels[i]) { regels[i] = zonder; break; }
  }
  return { tekst: regels.join("\n"), eersteRegel: regels[begin], regelnummer: begin + 1 };
}

// Voegt een notitie toe onderaan het blok van de taak, letterlijk zoals hij
// getypt werd. Lege regels vallen weg: die zouden het blok afbreken.
function voegNotitieToe(markdown, eersteRegel, regelnummer, moment, tekst) {
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  const [eerste, ...rest] = tekst.split(/\r?\n/).filter((r) => r.trim() !== "");
  const nieuw = [`      - Notitie ${moment}, via de app: ${eerste}`, ...rest.map((r) => `        ${r}`)];
  regels.splice(einde, 0, ...nieuw);
  return { tekst: regels.join("\n"), eersteRegel: regels[begin], regelnummer: begin + 1 };
}

// Een taak, belofte of afspraak verplaatsen: [due:: …] krijgt de nieuwe datum,
// en onderaan het blok komt een notitie met de oude en de nieuwe datum en de
// opmerking, letterlijk. Zonder opmerking wordt er niet verplaatst. Heeft een
// belofte nog geen einddatum, dan komt [due:: …] op het einde van haar tekst.
function verplaats(markdown, eersteRegel, regelnummer, datum, moment, notitie) {
  if (!notitie.trim()) throw new Error("Zeg waarom het verplaatst wordt. Er is niets weggeschreven.");
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  const tot = eindeTaaktekst(regels, begin, einde);
  let gezet = false;
  for (let i = begin; i < tot && !gezet; i++) {
    const nieuw = regels[i].replace(/\[due::[^\]]*\]/, `[due:: ${datum}]`);
    if (nieuw !== regels[i]) { regels[i] = nieuw; gezet = true; }
  }
  if (!gezet) regels[tot - 1] = `${regels[tot - 1].replace(/\s+$/, "")} [due:: ${datum}]`;
  const na = regels.join("\n");
  return voegNotitieToe(na, regels[begin], begin + 1, moment, notitie);
}

// Hoe een datum in de notitie van een verplaatsing staat: "dinsdag 22/12",
// met het jaar erbij als het niet dit jaar is.
function datumInZin(tekst) {
  const d = vanISO(tekst);
  const jaar = d.getFullYear() === vandaag().getFullYear() ? "" : `/${d.getFullYear()}`;
  return `${DAGEN_VOLUIT[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}${jaar}`;
}

function verplaatsZin(oud, nieuw, opmerking) {
  const [eerste, ...rest] = opmerking.split(/\r?\n/).filter((r) => r.trim() !== "");
  const kop = oud ? `Verplaatst van ${datumInZin(oud)} naar ${datumInZin(nieuw)}` : `Einddatum ${datumInZin(nieuw)}`;
  return [`${kop}: ${eerste}`, ...rest].join("\n");
}

// Een notitie die in de app bewerkt werd, houdt haar oude tekst bij in een
// regel eronder: "(Bewerkt JJJJ-MM-DD UU:MM. Was: …)". Die regels horen bij de
// geschiedenis, niet bij de tekst die je bewerkt.
const BEWERKT = /^\(Bewerkt \d{4}-\d{2}-\d{2} \d{2}:\d{2}\. Was: .*\)$/;

function notitieDelen(tekst) {
  const regels = tekst.split("\n");
  return {
    tekst: regels.filter((r) => !BEWERKT.test(r)).join("\n"),
    geschiedenis: regels.filter((r) => BEWERKT.test(r)),
  };
}

// Bewerkt de zoveelste notitie (vanaf 0) onder een vinkje. De datum van de
// notitie blijft; de nieuwe tekst komt letterlijk in haar plaats, en de oude
// op één regel eronder, na eventuele eerdere bewerkingen. Lege regels vallen
// weg, zoals bij een nieuwe notitie.
// Welke regel de zoveelste notitie is. Met `herken` ({ moment, eerste }: haar
// datum en eerste regel) moet het ook die notitie zijn; staat ze intussen op
// een andere plek, dan wordt ze daar gevonden, en anders is het een fout.
function kiesNotitie(regels, begin, einde, volgnummer, herken) {
  const plekken = [];
  for (let i = begin + 1; i < einde; i++) if (NOTITIE.test(regels[i])) plekken.push(i);
  const past = (i) => {
    if (!herken) return true;
    const [, m, eerste] = regels[i].match(NOTITIE);
    return m === herken.moment && eerste.trim() === herken.eerste.trim();
  };
  const plek = plekken[volgnummer] !== undefined && past(plekken[volgnummer]) ? plekken[volgnummer] : plekken.find((i) => herken && past(i));
  if (plek === undefined) throw new Error("Die notitie staat niet meer zo in het bestand. Vernieuw eerst.");
  return plek;
}

function bewerkNotitie(markdown, eersteRegel, regelnummer, volgnummer, nieuweTekst, moment, herken = null) {
  const [eerste, ...rest] = nieuweTekst.split(/\r?\n/).filter((r) => r.trim() !== "");
  if (!eerste) throw new Error("Een notitie heeft een tekst nodig. Er is niets weggeschreven.");
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  const plek = kiesNotitie(regels, begin, einde, volgnummer, herken);
  let tot = plek + 1;
  while (tot < einde && !NOTITIE.test(regels[tot]) && /^\s{8,}\S/.test(regels[tot])) tot++;
  const [, oudMoment, oudEerste] = regels[plek].match(NOTITIE);
  const oud = notitieDelen([oudEerste, ...regels.slice(plek + 1, tot).map((r) => r.trim())].join("\n"));
  if (oud.tekst.replace(/\s+/g, " ").trim() === nieuweTekst.replace(/\s+/g, " ").trim()) {
    throw new Error("Er is niets veranderd. Er is niets weggeschreven.");
  }
  const nieuw = [
    `      - Notitie ${oudMoment}, via de app: ${eerste}`,
    ...rest.map((r) => `        ${r}`),
    ...oud.geschiedenis.map((r) => `        ${r}`),
    `        (Bewerkt ${moment}. Was: ${oud.tekst.split("\n").join(" / ")})`,
  ];
  regels.splice(plek, tot - plek, ...nieuw);
  return { tekst: regels.join("\n"), eersteRegel: regels[begin], regelnummer: begin + 1 };
}

// Haalt de zoveelste notitie (vanaf 0) onder een vinkje weg, alleen met een
// opmerking. Er gaat niets verloren: onderaan het blok komt een commentaar op
// één regel met de datum van de notitie, de opmerking en wat er stond
// (nieuwe regels worden " / "). Obsidian toont het niet, de app ook niet.
function verwijderNotitie(markdown, eersteRegel, regelnummer, volgnummer, opmerking, moment, herken = null) {
  const reden = opmerking.split(/\r?\n/).map((r) => r.trim()).filter(Boolean).join(" / ");
  if (!reden) throw new Error("Zeg waarom de notitie weg mag. Er is niets weggeschreven.");
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  const plek = kiesNotitie(regels, begin, einde, volgnummer, herken);
  let tot = plek + 1;
  while (tot < einde && !NOTITIE.test(regels[tot]) && !COMMENTAAR.test(regels[tot]) && /^\s{8,}\S/.test(regels[tot])) tot++;
  const [, oudMoment, oudEerste] = regels[plek].match(NOTITIE);
  const was = [oudEerste, ...regels.slice(plek + 1, tot).map((r) => r.trim())].filter(Boolean).join(" / ");
  const veilig = (t) => t.replace(/--+>/g, (m) => m.replace(/-/g, "‑"));
  const commentaar = `      <!-- Notitie ${oudMoment} weggehaald ${moment}, eigen zeggen, via de app: ` +
    `${veilig(reden)}. Was: ${veilig(was)} -->`;
  regels.splice(plek, tot - plek);
  regels.splice(einde - (tot - plek), 0, commentaar);
  return { tekst: regels.join("\n"), eersteRegel: regels[begin], regelnummer: begin + 1 };
}

// "[wacht:: Tom]" op een taak: je wacht op die persoon. Vlak voor [cat:: …],
// zoals het ✅ van afvinken. Staat er al een, dan wordt die vervangen; zonder
// naam valt het veld weg. Aan de tekst van de taak verandert niets.
function zetWacht(markdown, eersteRegel, regelnummer, naam) {
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  let tot = eindeTaaktekst(regels, begin, einde);
  for (let i = begin; i < tot; i++) {
    const zonder = regels[i].replace(/\[wacht::[^\]]*\] ?/, "").replace(/\s+$/, "");
    if (zonder === regels[i]) continue;
    if (i > begin && zonder.trim() === "") { regels.splice(i, 1); tot--; i--; } else regels[i] = zonder;
  }
  if (naam) {
    const veld = `[wacht:: ${naam}]`;
    const plek = [/\[cat::/, /\[due::/].map((patroon) => {
      for (let i = begin; i < tot; i++) if (patroon.test(regels[i])) return [i, patroon];
      return null;
    }).find(Boolean);
    if (plek) {
      const [i, patroon] = plek;
      regels[i] = regels[i].replace(patroon, (gevonden) => `${veld} ${gevonden}`);
    } else {
      regels[tot - 1] = `${regels[tot - 1].replace(/\s+$/, "")} ${veld}`;
    }
  }
  return { tekst: regels.join("\n"), eersteRegel: regels[begin], regelnummer: begin + 1 };
}

// Een naam in een veld: geen haken, want die breken [veld:: …].
function schoneNaam(naam) {
  return naam.replace(/[[\]]/g, "").replace(/\s+/g, " ").trim();
}

// Een nieuw vinkje in dezelfde vorm als de rest: de tekst letterlijk, dan de
// herkomst, dan de velden. Alleen regeleinden worden spaties, want het is één
// opsommingsteken. Lange regels lopen verder met zes spaties inspringing.
function vinkjeRegels(tekst, datum, velden) {
  const woorden = [...tekst.replace(/\s+/g, " ").trim().split(" "), `— ${datum},`, "eigen", "zeggen,", "via", "de", "app"];
  const regels = [];
  let regel = "- [ ]";
  for (const woord of woorden) {
    if (regel.length + 1 + woord.length > 80 && regel.trim() !== "- [ ]") {
      regels.push(regel);
      regel = "     ";
    }
    regel += ` ${woord}`;
  }
  const staart = velden.filter(Boolean).join(" ");
  regels.push(staart ? `${regel} ${staart}` : regel);
  return regels;
}

// Een nieuwe taak komt onderaan de sectie "## Open": tekst, herkomst, eventueel
// op wie je wacht, categorie en einddatum.
function nieuweTaakRegels(tekst, categorie, termijn, datum, wacht = "", elke = "") {
  return vinkjeRegels(tekst, datum, [wacht && `[wacht:: ${wacht}]`, elke && `[elke:: ${elke}]`,
    `[cat:: ${categorie}]`, `[due:: ${termijn}]`]);
}

// --- herhalende taken ------------------------------------------------------------------------
//
// [elke:: week] op een taak: vink je ze af, dan komt dezelfde taak er meteen
// opnieuw bij, met de volgende einddatum, in dezelfde wijziging. Die datum is
// de oude plus de herhaling, en zo vaak als nodig tot ze na vandaag ligt.

const HERHALINGEN = ["dag", "werkdag", "week", "2 weken", "maand", "kwartaal", "jaar"];

function plusHerhaling(tekst, elke) {
  const d = vanISO(tekst);
  const dag = d.getDate();
  const maanden = (n) => {
    const doel = new Date(d.getFullYear(), d.getMonth() + n, 1);
    const laatste = new Date(doel.getFullYear(), doel.getMonth() + 1, 0).getDate();
    return new Date(doel.getFullYear(), doel.getMonth(), Math.min(dag, laatste));
  };
  if (elke === "dag") d.setDate(dag + 1);
  else if (elke === "werkdag") { do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6); }
  else if (elke === "week") d.setDate(dag + 7);
  else if (elke === "2 weken") d.setDate(dag + 14);
  else if (elke === "maand") return iso(maanden(1));
  else if (elke === "kwartaal") return iso(maanden(3));
  else if (elke === "jaar") return iso(maanden(12));
  else return null;
  return iso(d);
}

function volgendeTermijn(termijn, elke) {
  const vandaagISO = iso(vandaag());
  let volgende = plusHerhaling(termijn || vandaagISO, elke);
  for (let i = 0; volgende && volgende <= vandaagISO && i < 1000; i++) volgende = plusHerhaling(volgende, elke);
  return volgende;
}

// Afvinken, en als de taak herhaalt, dezelfde taak opnieuw. De nieuwe krijgt
// dezelfde tekst (vóór de herkomst), categorie, wacht en herhaling.
function vinkAfEnHerhaal(markdown, item, datum) {
  const af = vinkAf(markdown, item.eersteRegel, item.regelnummer, datum);
  const volgende = item.elke && volgendeTermijn(item.termijn, item.elke);
  if (!volgende) return af;
  const nieuw = voegTaakToe(af.tekst, item.tekst.replace(/\s*✅ \d{4}-\d{2}-\d{2}/, ""), item.categorie, volgende, datum,
    item.wacht || "", item.elke);
  return { ...af, tekst: nieuw.tekst, volgende };
}

// Waar een nieuw vinkje in een sectie komt: na het blok van het laatste
// vinkje, zodat commentaren eronder (zoals "<!-- Op … weggehaald … -->")
// onderaan blijven. -1 als er nog geen vinkje staat.
function naLaatsteVinkje(regels, kop, einde) {
  let laatste = -1;
  for (let i = kop + 1; i < einde; i++) if (/^- \[/.test(regels[i])) laatste = i;
  if (laatste === -1) return -1;
  let na = laatste + 1;
  while (na < einde && /^\s+\S/.test(regels[na])) na++;
  return na;
}

// Een nieuwe belofte komt onderaan "## Afspraken" in de notitie van die
// persoon. Beloofde de ander het, dan met [door:: Voornaam]. Een einddatum is
// er alleen als hij er een gaf. Een leeg vinkje uit het sjabloon wordt
// vervangen. Heeft de notitie nog geen "## Afspraken", dan komt die er vlak
// voor "## Waarnemingen", zoals in sjablonen/persoon.md.
function voegBelofteToe(markdown, nieuw) {
  const regels = markdown.split("\n");
  const kop = regels.findIndex((r) => /^## Afspraken\s*$/.test(r));
  if (kop === -1) {
    const plek = regels.findIndex((r) => /^## Waarnemingen\s*$/.test(r));
    if (plek === -1) {
      throw new Error("Deze notitie heeft geen \"## Afspraken\" en geen \"## Waarnemingen\". Er is niets weggeschreven.");
    }
    regels.splice(plek, 0, "## Afspraken", "", ...nieuw, "");
    return regels.join("\n");
  }
  let einde = regels.findIndex((r, i) => i > kop && /^#{1,2} /.test(r));
  if (einde === -1) einde = regels.length;
  while (einde > kop + 1 && regels[einde - 1].trim() === "") einde--;
  const leeg = regels.findIndex((r, i) => i > kop && i < einde && /^- \[ \]\s*$/.test(r));
  if (leeg !== -1) {
    regels.splice(leeg, 1, ...nieuw);
    return regels.join("\n");
  }
  const na = naLaatsteVinkje(regels, kop, einde);
  if (na !== -1) {
    regels.splice(na, 0, ...nieuw);
    return regels.join("\n");
  }
  const voor = [""];
  const witNa = /^#/.test(regels[einde] || "") ? [""] : [];
  regels.splice(einde, 0, ...voor, ...nieuw, ...witNa);
  return regels.join("\n");
}

// Een nieuwe afspraak komt in agenda.md onder "## Wat eraan komt", na de
// laatste afspraak die er staat, zodat de commentaren eronder onderaan blijven.
function voegAfspraakToe(markdown, nieuw) {
  const regels = markdown.split("\n");
  const kop = regels.findIndex((r) => /^## Wat eraan komt\s*$/.test(r));
  if (kop === -1) throw new Error("agenda.md heeft geen \"## Wat eraan komt\" meer. Er is niets weggeschreven.");
  let einde = regels.findIndex((r, i) => i > kop && /^#{1,2} /.test(r));
  if (einde === -1) einde = regels.length;
  const na = naLaatsteVinkje(regels, kop, einde);
  if (na === -1) {
    regels.splice(kop + 1, 0, "", ...nieuw);
    return regels.join("\n");
  }
  regels.splice(na, 0, ...nieuw);
  return regels.join("\n");
}

// Een taak, belofte of afspraak bewerken, alleen met een opmerking. Alleen haar tekst
// verandert: wat vóór de herkomst staat (het eerste " — " met een datum). De
// herkomst, de regels erna, de velden en de notities blijven letterlijk staan.
// Kies je een andere categorie, dan verandert [cat:: ] mee; bij een belofte
// kan [door:: ] veranderen (door: undefined laat het, "" haalt het weg).
// Onderaan komt een notitie met de opmerking en wat er was, zodat er niets
// verloren gaat. Zonder nieuwe tekst (null) blijven de regels zoals ze zijn.
function bewerkTaak(markdown, eersteRegel, regelnummer, nieuweTekst, categorie, moment, notitie, door, elke) {
  if (nieuweTekst !== null && !nieuweTekst.trim()) throw new Error("De taak heeft een tekst nodig. Er is niets weggeschreven.");
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  let tot = eindeTaaktekst(regels, begin, einde);
  if (nieuweTekst !== null) tot = vervangTaaktekst(regels, begin, tot, nieuweTekst);
  if (categorie) {
    for (let i = begin; i < tot; i++) {
      const anders = regels[i].replace(/\[cat::[^\]]*\]/, `[cat:: ${categorie}]`);
      if (anders !== regels[i]) { regels[i] = anders; break; }
    }
  }
  if (door !== undefined) {
    for (let i = begin; i < tot; i++) {
      const zonder = regels[i].replace(/ ?\[door::[^\]]*\]/, "");
      if (zonder !== regels[i]) { regels[i] = zonder; break; }
    }
    if (door) {
      const veld = `[door:: ${door}]`;
      let gezet = false;
      for (let i = begin; i < tot && !gezet; i++) {
        if (/\[due::/.test(regels[i])) { regels[i] = regels[i].replace(/\[due::/, `${veld} [due::`); gezet = true; }
      }
      if (!gezet) regels[tot - 1] = `${regels[tot - 1].replace(/\s+$/, "")} ${veld}`;
    }
  }
  // [elke:: ] op een taak: undefined laat het, "" haalt het weg. Vlak voor [cat:: ].
  if (elke !== undefined) {
    for (let i = begin; i < tot; i++) {
      const zonder = regels[i].replace(/ ?\[elke::[^\]]*\]/, "");
      if (zonder !== regels[i]) { regels[i] = zonder; break; }
    }
    if (elke) {
      const veld = `[elke:: ${elke}]`;
      let gezet = false;
      for (let i = begin; i < tot && !gezet; i++) {
        if (/\[cat::/.test(regels[i])) { regels[i] = regels[i].replace(/\[cat::/, `${veld} [cat::`); gezet = true; }
      }
      if (!gezet) regels[tot - 1] = `${regels[tot - 1].replace(/\s+$/, "")} ${veld}`;
    }
  }
  return voegNotitieToe(regels.join("\n"), regels[begin], begin + 1, moment, notitie);
}

// Vervangt in regels[begin..tot) het tekstdeel en geeft het nieuwe tot terug.
function vervangTaaktekst(regels, begin, tot, nieuweTekst) {
  // Waar de herkomst begint: regel en kolom.
  let lijn = -1;
  let kolom = -1;
  for (let i = begin; i < tot && lijn === -1; i++) {
    const vanaf = i === begin ? 6 : 0;
    const m = regels[i].slice(vanaf).match(/(^|\s)—\s*\d{4}-\d{2}-\d{2}/);
    if (m) { lijn = i; kolom = vanaf + m.index + m[1].length; }
  }
  const tekstEinde = lijn === -1 ? tot - 1 : lijn;
  const oudStuk = regels.slice(begin, tekstEinde + 1).map((r, i) => {
    let stuk = i === 0 ? r.slice(6) : r.trim();
    if (begin + i === lijn) stuk = r.slice(i === 0 ? 6 : 0, kolom).trim();
    return stuk;
  }).join(" ");
  // Velden die in het tekstdeel stonden, blijven erachter staan.
  const velden = (oudStuk.match(/\[[a-z]+::[^\]]*\]/g) || []).join(" ");
  const rest = lijn === -1 ? "" : regels[lijn].slice(kolom).trim();

  const woorden = [...nieuweTekst.replace(/\s+/g, " ").trim().split(" ")];
  if (velden) woorden.push(...velden.split(" "));
  const nieuw = [];
  let regel = "- [ ]";
  for (const woord of woorden) {
    if (regel.length + 1 + woord.length > 80 && regel.trim() !== "- [ ]") {
      nieuw.push(regel);
      regel = "     ";
    }
    regel += ` ${woord}`;
  }
  if (rest) {
    if (regel.length + 1 + rest.length > 80) {
      nieuw.push(regel);
      regel = `      ${rest}`;
    } else {
      regel += ` ${rest}`;
    }
  }
  nieuw.push(regel);
  regels.splice(begin, tekstEinde - begin + 1, ...nieuw);
  return tot - (tekstEinde - begin + 1) + nieuw.length;
}

// Een taak, afspraak of belofte weghalen, alleen met een opmerking. Er gaat niets
// verloren: het blok komt letterlijk in een commentaar, zoals de kluis dat
// zelf doet ("<!-- Op … weggehaald … -->"), vlak onder de vinkjes van die
// sectie ("## Open" in taken.md, "## Wat eraan komt" in agenda.md,
// "## Afspraken" in mensen/) en boven de oudere commentaren. Met de opmerking
// erbij, ook letterlijk. Uit taken.md neemt `sessie` het mee.
const VERWIJDER_KOP = {
  vraag: /^## Vragen\s*$/,
  taak: /^## Open\s*$/,
  afspraak: /^## Wat eraan komt\s*$/,
  belofte: /^## Afspraken\s*$/,
};

function verwijderVinkje(markdown, eersteRegel, regelnummer, moment, opmerking, kopPatroon) {
  const [eerste, ...rest] = opmerking.split(/\r?\n/).filter((r) => r.trim() !== "");
  if (!eerste) throw new Error("Zeg waarom het weg mag. Er is niets weggeschreven.");
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  // "-->" zou het commentaar te vroeg sluiten.
  const veilig = (r) => r.replace(/--+>/g, (m) => m.replace(/-/g, "‑"));
  const blok = regels.slice(begin, einde);
  const commentaar = [
    `<!-- Op ${moment} weggehaald, eigen zeggen, via de app: ${veilig(eerste)}`,
    ...rest.map((r) => `     ${veilig(r.trim())}`),
    "     Wat er stond:",
    ...blok.map((r) => `     ${veilig(r)}`),
  ];
  commentaar[commentaar.length - 1] += " -->";
  regels.splice(begin, einde - begin);
  if (begin > 0 && regels[begin - 1] === "" && regels[begin] === "") regels.splice(begin, 1);

  // Na het laatste vinkje onder de kop, met een witregel ervoor en erna.
  const kop = regels.findIndex((r) => kopPatroon.test(r));
  let plek;
  if (kop === -1) {
    plek = Math.min(begin, regels.length);
  } else {
    let sectieEinde = regels.findIndex((r, i) => i > kop && /^#{1,2} /.test(r));
    if (sectieEinde === -1) sectieEinde = regels.length;
    let laatste = kop;
    for (let i = kop + 1; i < sectieEinde; i++) if (/^- \[/.test(regels[i])) laatste = i;
    plek = laatste + 1;
    while (plek < sectieEinde && /^\s+\S/.test(regels[plek])) plek++;
  }
  while (plek < regels.length && regels[plek].trim() === "") plek++;
  const voor = plek > 0 && regels[plek - 1].trim() !== "" ? [""] : [];
  regels.splice(plek, 0, ...voor, ...commentaar, "");
  return regels.join("\n");
}

// Een nieuwe vraag komt onderaan "## Vragen" in de notitie van die persoon,
// na de laatste vraag. Is er nog geen "## Vragen", dan komt die vlak voor
// "## Waarnemingen", of anders onderaan.
function voegVraagToe(markdown, nieuw) {
  const regels = markdown.split("\n");
  const kop = regels.findIndex((r) => /^## Vragen\s*$/.test(r));
  if (kop === -1) {
    const plek = regels.findIndex((r) => /^## Waarnemingen\s*$/.test(r));
    if (plek !== -1) {
      regels.splice(plek, 0, "## Vragen", "", ...nieuw, "");
      return regels.join("\n");
    }
    while (regels.length && regels[regels.length - 1].trim() === "") regels.pop();
    regels.push("", "## Vragen", "", ...nieuw, "");
    return regels.join("\n");
  }
  let einde = regels.findIndex((r, i) => i > kop && /^#{1,2} /.test(r));
  if (einde === -1) einde = regels.length;
  const na = naLaatsteVinkje(regels, kop, einde);
  if (na !== -1) {
    regels.splice(na, 0, ...nieuw);
    return regels.join("\n");
  }
  while (einde > kop + 1 && regels[einde - 1].trim() === "") einde--;
  const witNa = /^#/.test(regels[einde] || "") ? [""] : [];
  regels.splice(einde, 0, "", ...nieuw, ...witNa);
  return regels.join("\n");
}

// Een vraag beantwoorden: het antwoord als notitie (als er een is), dan
// afgevinkt. In één keer, zodat het één wijziging is.
function beantwoordVraag(markdown, eersteRegel, regelnummer, moment, antwoord, datum) {
  let huidig = { tekst: markdown, eersteRegel, regelnummer };
  if (antwoord.trim()) {
    huidig = voegNotitieToe(huidig.tekst, eersteRegel, regelnummer, moment, `Antwoord: ${antwoord}`);
  }
  return vinkAf(huidig.tekst, huidig.eersteRegel, huidig.regelnummer, datum, [/\[due::/]);
}

function voegTaakToe(markdown, tekst, categorie, termijn, datum, wacht = "", elke = "") {
  const regels = markdown.split("\n");
  const kop = regels.findIndex((r) => /^## Open\s*$/.test(r));
  if (kop === -1) throw new Error("taken.md heeft geen sectie \"## Open\" meer. Er is niets weggeschreven.");
  let einde = regels.findIndex((r, i) => i > kop && /^#{1,2} /.test(r));
  if (einde === -1) einde = regels.length;
  while (einde > kop + 1 && regels[einde - 1].trim() === "") einde--;
  const nieuw = nieuweTaakRegels(tekst, categorie, termijn, datum, wacht, elke);
  const na = naLaatsteVinkje(regels, kop, einde);
  if (na !== -1) {
    regels.splice(na, 0, ...nieuw);
    return { tekst: regels.join("\n"), regelnummer: na + 1 };
  }
  const witregel = [""];
  regels.splice(einde, 0, ...witregel, ...nieuw);
  return { tekst: regels.join("\n"), regelnummer: einde + witregel.length + 1 };
}

// --- notities lezen ------------------------------------------------------------

// Een regel "- [ ] " zonder inspringing begint een item. De ingesprongen
// regels erna horen er nog bij.
// `pad` is het pad van het bestand, met de repo ervoor als het een gedeelde is.
function leesLijst(markdown, bron, mensen, pad = "") {
  const gedeeld = pad ? deelPad(pad).gedeeld : null;
  const regels = markdown.split(/\r?\n/);
  const ruw = [];
  let huidige = null;

  regels.forEach((regel, index) => {
    const begin = regel.match(/^- \[( |x|X)\] (.*)$/);
    if (begin) {
      huidige = { regelnummer: index + 1, regel, af: begin[1] !== " ", delen: [begin[2].trim()], notities: [] };
      ruw.push(huidige);
    } else if (huidige && COMMENTAAR.test(regel)) {
      // Een weggehaalde notitie: hoort bij het blok, wordt niet getoond.
    } else if (huidige && NOTITIE.test(regel)) {
      const [, moment, tekst] = regel.match(NOTITIE);
      huidige.notities.push({ moment, tekst });
    } else if (huidige && huidige.notities.length && /^\s{8,}\S/.test(regel)) {
      const laatste = huidige.notities[huidige.notities.length - 1];
      laatste.tekst += `\n${regel.trim()}`;
    } else if (huidige && /^\s+\S/.test(regel)) {
      huidige.delen.push(regel.trim());
    } else {
      huidige = null;
    }
  });

  return ruw.map((item) => {
    let tekst = item.delen.join(" ");

    const termijn = tekst.match(/\[due::\s*(\d{4}-\d{2}-\d{2})\s*\]/);
    const categorie = tekst.match(/\[cat::\s*([^\]]+?)\s*\]/);
    const door = tekst.match(/\[door::\s*([^\]]+?)\s*\]/);
    const wacht = tekst.match(/\[wacht::\s*([^\]]+?)\s*\]/);
    const elke = tekst.match(/\[elke::\s*([^\]]+?)\s*\]/);
    tekst = tekst.replace(/\s*\[(due|cat|door|wacht|elke)::[^\]]*\]/g, "").trim();

    // De herkomst begint bij het eerste " — " dat gevolgd wordt door een datum.
    let herkomst = "";
    const knip = tekst.search(/\s—\s*\d{4}-\d{2}-\d{2}/);
    if (knip !== -1) {
      herkomst = tekst.slice(knip).replace(/^\s—\s*/, "");
      tekst = tekst.slice(0, knip).trim();
    }

    // Wanneer er laatst iets bewoog: de nieuwste datum in het blok, in de
    // herkomst, een latere regel of een notitie. De einddatum en het ✅ tellen
    // niet, en een datum na vandaag ook niet.
    const bewogen = laatstBewogen(item.delen.join(" "), item.notities);
    const verplaatst = telVerplaatsingen(item.delen.join(" "), item.notities);

    // Op wie je wacht, telt ook als persoon bij de taak, zodat ze in het
    // persoonfilter en in de voorbereiding op een afspraak met hem opduikt.
    const ruw = item.delen.join(" ");
    const personen = personenIn(ruw, mensen);
    const bestanden = bestandenIn(ruw, mensen);
    const wachtOp = wacht ? kaal(wacht[1]) : null;
    if (wachtOp) {
      const bestand = naamNaarBestand(wachtOp);
      if (!bestand || !bestanden.includes(bestand)) {
        if (bestand) bestanden.push(bestand);
        if (!personen.includes(wachtOp)) personen.push(wachtOp);
      }
    }

    return {
      bron,
      pad: pad || { taak: "taken.md", afspraak: "agenda.md" }[bron] || "",
      ...(gedeeld ? { gedeeld: gedeeld.repo } : {}),
      regelnummer: item.regelnummer,
      eersteRegel: item.regel,
      af: item.af,
      tekst,
      onderwerp: onderwerpVan(tekst),
      herkomst,
      termijn: termijn ? termijn[1] : null,
      categorie: categorie ? normaliseerCategorie(categorie[1]) : null,
      personen,
      bestanden,
      door: door ? kaal(door[1]) : null,
      wacht: wachtOp,
      elke: elke ? elke[1].toLowerCase() : null,
      bewogen,
      verplaatst,
      notities: item.notities,
    };
  });
}

// Hoe vaak een taak, belofte of afspraak al verplaatst werd: de notities
// "Verplaatst van … naar …" uit de app, en in de tekst de regels die Claude of
// hij zelf schreef: "Verplaatst naar", "Uitgesteld naar", "Verlengd naar".
const VAAK_VERPLAATST = 3;

function telVerplaatsingen(ruw, notities) {
  const inTekst = (ruw.match(/\b(verplaatst|uitgesteld|verlengd) naar\b/gi) || []).length;
  const inNotities = notities.filter((n) => /^Verplaatst van /.test(n.tekst)).length;
  return inTekst + inNotities;
}

function verplaatstTekst(n) {
  return n === 1 ? "één keer verplaatst" : `${n} keer verplaatst`;
}

function laatstBewogen(ruw, notities) {
  const zonder = ruw.replace(/\[(due|cat|door|wacht|elke)::[^\]]*\]/g, "").replace(/✅ \d{4}-\d{2}-\d{2}/g, "");
  const nu = iso(vandaag());
  const datums = [...zonder.matchAll(/\d{4}-\d{2}-\d{2}/g), ...notities.map((n) => [n.moment.slice(0, 10)])]
    .map((m) => m[0]).filter((d) => d <= nu && !Number.isNaN(vanISO(d).getTime()));
  return datums.length ? datums.sort().pop() : null;
}

// Hoeveel dagen een open taak of belofte al stilligt, of 0 als ze beweegt.
function stilDagen(i) {
  if (i.af || !i.bewogen || (i.bron !== "taak" && i.bron !== "belofte")) return 0;
  const dagen = -dagenTot(i.bewogen);
  return dagen >= STIL_NA ? dagen : 0;
}

function stilTekst(dagen) {
  return dagen < 21 ? `ligt ${dagen} dagen stil` : `ligt ${Math.floor(dagen / 7)} weken stil`;
}

function normaliseerCategorie(ruw) {
  const gevonden = CATEGORIEEN.find((c) => c.toLowerCase() === ruw.toLowerCase());
  return gevonden || ruw;
}

// De eerste zin, zonder Obsidian-opmaak, hoogstens een regel of twee.
function onderwerpVan(tekst) {
  let zin = kaal(tekst).split(/(?<=[.?!])\s|\sZie\s/)[0];
  if (zin.length > 110) zin = zin.slice(0, 105).replace(/\s+\S*$/, "") + "…";
  return zin.replace(/[.:]$/, "");
}

// Personen zijn links naar een notitie in mensen/.
function personenIn(tekst, mensen) {
  const namen = [];
  for (const [, doel, alias] of tekst.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)) {
    const bestand = doel.split("/").pop();
    if (!mensen.has(bestand)) continue;
    const naam = alias || bestand.split("-")[0].replace(/^./, (l) => l.toUpperCase());
    if (!namen.includes(naam)) namen.push(naam);
  }
  return namen;
}

// Dezelfde links, maar als bestandsnaam in mensen/. Een alias uit de notitie
// zelf telt ook, zodat [[tom-b]] bij tom-beta uitkomt.
function bestandenIn(tekst, mensen) {
  const bestanden = [];
  for (const [, doel] of tekst.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]+)?\]\]/g)) {
    const naam = doel.split("/").pop().trim();
    const bestand = mensen.has(naam) ? naam : aliasNaarBestand(naam);
    if (bestand && !bestanden.includes(bestand)) bestanden.push(bestand);
  }
  return bestanden;
}

// Een losse naam, zoals in [wacht:: Tom], naar een notitie in mensen/: de
// bestandsnaam, de volledige naam, een alias, of een voornaam die maar één
// keer voorkomt.
function naamNaarBestand(naam) {
  const zoek = plat(naam.trim());
  const alle = [...stand.personen];
  const op = (past) => {
    const treffers = alle.filter(([bestand, p]) => past(bestand, p));
    return treffers.length === 1 ? treffers[0][0] : null;
  };
  return op((b) => plat(b) === zoek) ||
    op((b, p) => plat(p.titel) === zoek || p.aliassen.some((a) => plat(a) === zoek)) ||
    op((b, p) => plat(p.voornaam) === zoek);
}

function aliasNaarBestand(naam) {
  const zoek = naam.toLowerCase();
  for (const [bestand, p] of stand.personen) {
    if (p.aliassen.some((a) => a.toLowerCase() === zoek)) return bestand;
  }
  return null;
}

// De naam bovenaan een persoonsnotitie en de aliassen uit de velden.
function leesPersoon(markdown, bestand) {
  const voorwerk = (markdown.match(/^---\n([\s\S]*?)\n---/) || [, ""])[1];
  const aliassen = [];
  const opEenRegel = voorwerk.match(/^aliases:\s*\[([^\]]*)\]/m);
  if (opEenRegel) {
    aliassen.push(...opEenRegel[1].split(",").map((a) => a.trim().replace(/^["']|["']$/g, "")).filter(Boolean));
  } else {
    const lijst = voorwerk.match(/^aliases:\s*\n((?:\s+- .*\n?)+)/m);
    if (lijst) aliassen.push(...lijst[1].split("\n").map((r) => r.replace(/^\s+- /, "").trim().replace(/^["']|["']$/g, "")).filter(Boolean));
  }
  const kop = markdown.match(/^# (.+)$/m);
  const titel = kop ? kop[1].trim() : bestand.replace(/-/g, " ");
  const bedrijf = (voorwerk.match(/^bedrijf:[ \t]*(.+)$/m) || [, ""])[1].trim();
  return { titel, voornaam: titel.split(/\s+/)[0], aliassen, bedrijf };
}

// Open afspraken in een persoonsnotitie: de vinkjes onder "## Afspraken".
// Ze worden alleen gelezen; die notities werk je bij in Obsidian of met Claude.
function leesBeloftes(markdown, bestand, mensen, ookAf = false) {
  return leesPersoonSectie(markdown, bestand, mensen, ookAf, /^## Afspraken\s*$/, "belofte", "Beloftes");
}

// Vragen die je iemand wil stellen: de vinkjes onder "## Vragen" in de notitie
// van die persoon. Beantwoord is afgevinkt, met het antwoord als notitie.
function leesVragen(markdown, bestand, mensen, ookAf = false) {
  return leesPersoonSectie(markdown, bestand, mensen, ookAf, /^## Vragen\s*$/, "vraag", "Vragen");
}

function leesPersoonSectie(markdown, bestand, mensen, ookAf, kopPatroon, bron, categorie) {
  const regels = markdown.split(/\r?\n/);
  const begin = regels.findIndex((r) => kopPatroon.test(r));
  if (begin === -1) return [];
  let einde = regels.findIndex((r, i) => i > begin && /^#{1,2} /.test(r));
  if (einde === -1) einde = regels.length;
  const stuk = regels.slice(begin + 1, einde).join("\n");
  const naam = bestand.split("-")[0].replace(/^./, (l) => l.toUpperCase());
  return leesLijst(stuk, bron, mensen)
    .filter((i) => ookAf || !i.af)
    .map((i) => ({
      ...i,
      pad: `mensen/${bestand}.md`,
      bij: bestand,
      regelnummer: i.regelnummer + begin + 1,
      categorie,
      personen: i.personen.includes(naam) || i.personen.some((p) => p.startsWith(naam)) ? i.personen : [naam, ...i.personen],
    }));
}

// De werklijst met BNS, per kopje. Alleen lezen. "Afgerond" blijft weg.
function leesWerklijst(markdown) {
  const tekst = markdown.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/<!--[\s\S]*?-->/g, "");
  const secties = [];
  let sectie = null;
  let blok = null; // { soort: "alinea" | "punt", regels: [] }
  const sluit = () => { if (blok && sectie) sectie.blokken.push(blok); blok = null; };
  for (const regel of tekst.split(/\r?\n/)) {
    const kop = regel.match(/^## (.+)$/);
    if (kop) {
      sluit();
      sectie = { titel: kop[1].trim(), blokken: [] };
      secties.push(sectie);
    } else if (!sectie) {
      continue;
    } else if (/^- /.test(regel)) {
      sluit();
      blok = { soort: "punt", regels: [regel.slice(2)] };
    } else if (regel.trim() === "") {
      if (blok && blok.soort === "alinea") sluit();
    } else if (blok && blok.soort === "punt" && /^\s+\S/.test(regel)) {
      blok.regels.push(regel);
    } else {
      if (!blok || blok.soort !== "alinea") { sluit(); blok = { soort: "alinea", regels: [] }; }
      blok.regels.push(regel.trim());
    }
  }
  sluit();
  return secties.filter((s) => !/^Afgerond/i.test(s.titel) && s.blokken.length);
}

// Punten uit de werklijst met een [due:: …], voor de kalender. Een deelpunt met
// een termijn telt apart; anders het punt of de alinea als geheel.
function werklijstItems(secties, mensen) {
  const items = [];
  const maak = (sectie, delen) => {
    const ruw = delen.join(" ");
    const termijn = ruw.match(/\[due::\s*(\d{4}-\d{2}-\d{2})\s*\]/);
    if (!termijn) return;
    const tekst = ruw.replace(/\s*\[(due|cat|door|wacht|elke)::[^\]]*\]/g, "").trim();
    items.push({
      bron: "bns", pad: "paesmans/bns-werklijst.md", sectie, af: false,
      tekst, onderwerp: onderwerpVan(tekst), herkomst: "", termijn: termijn[1],
      categorie: "BNS", personen: personenIn(ruw, mensen), bestanden: bestandenIn(ruw, mensen), notities: [],
    });
  };
  for (const s of secties) {
    for (const b of s.blokken) {
      if (b.soort === "alinea") { maak(s.titel, b.regels); continue; }
      const hoofd = [];
      const deel = [];
      for (const r of b.regels) {
        if (/^\s+- /.test(r)) deel.push([r.replace(/^\s+- /, "")]);
        else if (deel.length) deel[deel.length - 1].push(r.trim());
        else hoofd.push(r.trim());
      }
      const metTermijn = deel.filter((d) => /\[due::/.test(d.join(" ")));
      metTermijn.forEach((d) => maak(s.titel, d));
      if (/\[due::/.test(hoofd.join(" ")) || !metTermijn.length) maak(s.titel, hoofd);
    }
  }
  return items;
}

// Een punt met eventueel ingesprongen deelpunten eronder.
function puntHtml(regels) {
  const hoofd = [];
  const deel = [];
  for (const r of regels) {
    if (/^\s+- /.test(r)) deel.push(r.replace(/^\s+- /, ""));
    else if (deel.length) deel[deel.length - 1] += ` ${r.trim()}`;
    else hoofd.push(r.trim());
  }
  const onder = deel.length ? `<ul>${deel.map((d) => `<li>${opmaak(d)}</li>`).join("")}</ul>` : "";
  return `<li>${opmaak(hoofd.join(" "))}${onder}</li>`;
}

function toonWerklijst() {
  if (!stand.werklijst) {
    el("werklijst").innerHTML = `<p class="leeg">De werklijst kon niet gelezen worden.</p>`;
    return;
  }
  el("werklijst").innerHTML = stand.werklijst.map((s, n) => {
    const punten = s.blokken.filter((b) => b.soort === "punt").length;
    const inhoud = [];
    let lijst = [];
    const leeg = () => { if (lijst.length) inhoud.push(`<ul>${lijst.join("")}</ul>`); lijst = []; };
    for (const b of s.blokken) {
      if (b.soort === "punt") lijst.push(puntHtml(b.regels));
      else { leeg(); inhoud.push(`<p>${opmaak(b.regels.join(" "))}</p>`); }
    }
    leeg();
    const open = stand.werklijstOpen.has(s.titel) ? " open" : "";
    return `<details class="kaart sectie"${open} data-sectie="${ontsnap(s.titel)}">
      <summary><span>${opmaak(s.titel)}</span><span class="aantal">${punten || ""}</span></summary>
      <div class="sectie-inhoud">${inhoud.join("")}</div></details>`;
  }).join("");
}

// --- opmaak ---------------------------------------------------------------------------

function ontsnap(tekst) {
  return tekst
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function kaal(tekst) {
  return tekst
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, (_, pad) => pad.split("/").pop())
    .replace(/[`*]/g, "");
}

function opmaak(tekst) {
  return ontsnap(tekst.replace(/\s*\[(due|cat|door|wacht|elke)::[^\]]*\]/g, ""))
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, (_, pad) => pad.split("/").pop())
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

// --- datums --------------------------------------------------------------------------

function iso(datum) {
  const m = String(datum.getMonth() + 1).padStart(2, "0");
  const d = String(datum.getDate()).padStart(2, "0");
  return `${datum.getFullYear()}-${m}-${d}`;
}

function vanISO(tekst) {
  const [j, m, d] = tekst.split("-").map(Number);
  return new Date(j, m - 1, d);
}

function vandaag() {
  const nu = new Date();
  return new Date(nu.getFullYear(), nu.getMonth(), nu.getDate());
}

function dagenTot(tekst) {
  return Math.round((vanISO(tekst) - vandaag()) / 86400000);
}

const DAGEN = ["zo", "ma", "di", "wo", "do", "vr", "za"];
const DAGEN_VOLUIT = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];
const MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli",
  "augustus", "september", "oktober", "november", "december"];

function korteDatum(tekst) {
  const datum = vanISO(tekst);
  const jaar = datum.getFullYear() === new Date().getFullYear() ? "" : `/${datum.getFullYear()}`;
  return `${DAGEN[datum.getDay()]} ${datum.getDate()}/${datum.getMonth() + 1}${jaar}`;
}

function relatief(tekst) {
  const dagen = dagenTot(tekst);
  if (dagen < -1) return `${-dagen} dagen te laat`;
  if (dagen === -1) return "gisteren";
  if (dagen === 0) return "vandaag";
  if (dagen === 1) return "morgen";
  return `over ${dagen} dagen`;
}

function toestand(tekst) {
  if (!tekst) return "";
  const dagen = dagenTot(tekst);
  if (dagen < 0) return "te-laat";
  if (dagen === 0) return "vandaag";
  return "";
}

// --- selecties ------------------------------------------------------------------------

const openTaken = () => stand.items.filter((i) => (i.bron === "taak" || i.bron === "belofte") && !i.af);
const openAfspraken = () => stand.items.filter((i) => i.bron === "afspraak" && !i.af);

const TEGELS = [
  { sleutel: "te-laat", naam: "Te laat", past: (i) => i.termijn && dagenTot(i.termijn) < 0, bron: "taak" },
  { sleutel: "vandaag", naam: "Vandaag", past: (i) => i.termijn && dagenTot(i.termijn) === 0, bron: "taak" },
  { sleutel: "week", naam: "Deze week", past: (i) => i.termijn && dagenTot(i.termijn) >= 0 && dagenTot(i.termijn) <= 7, bron: "taak" },
  { sleutel: "afspraken", naam: "Afspraken deze week", past: (i) => i.termijn && dagenTot(i.termijn) >= 0 && dagenTot(i.termijn) <= 7, bron: "afspraak" },
  { sleutel: "stil", naam: `Ligt ${STIL_NA}+ dagen stil`, past: (i) => stilDagen(i) > 0, bron: "taak" },
];

function zichtbareItems() {
  const tegel = TEGELS.find((t) => t.sleutel === stand.tegel);
  let lijst = tegel
    ? (tegel.bron === "afspraak" ? openAfspraken() : openTaken()).filter(tegel.past)
    : openTaken();
  if (stand.categorie !== "alle") {
    lijst = lijst.filter((i) => (i.categorie || "Zonder") === stand.categorie);
  }
  if (stand.persoon !== "alle") {
    lijst = lijst.filter((i) => i.personen.includes(stand.persoon));
  }
  return lijst.sort((a, b) => (a.termijn || "9999").localeCompare(b.termijn || "9999"));
}

// --- tonen: tegels en filters ---------------------------------------------------------------

function toonTegels() {
  el("tegels").innerHTML = TEGELS.map((t) => {
    const bron = t.bron === "afspraak" ? openAfspraken() : openTaken();
    const aantal = bron.filter(t.past).length;
    const actief = stand.tegel === t.sleutel ? " actief" : "";
    return `<button type="button" class="tegel ${t.sleutel}${actief}" data-tegel="${t.sleutel}">
      <div class="getal">${aantal}</div><div class="naam">${t.naam}</div></button>`;
  }).join("");
  el("tegels").hidden = false;
}

function toonFilters() {
  const taken = openTaken();
  const telCat = (c) => taken.filter((i) => (i.categorie || "Zonder") === c).length;
  const cats = KLUIS ? [...CATEGORIEEN] : [];
  if (telCat(CATEGORIE_SAMEN)) cats.push(CATEGORIE_SAMEN);
  if (telCat("Beloftes")) cats.push("Beloftes");
  if (telCat("Zonder")) cats.push("Zonder");
  const chips = [["alle", `Alle (${taken.length})`], ...cats.map((c) => [c, `${c} (${telCat(c)})`])]
    .map(([waarde, label]) =>
      `<button type="button" class="chip${stand.categorie === waarde ? " actief" : ""}" data-categorie="${waarde}">${ontsnap(label)}</button>`)
    .join("");

  const personen = [...new Set(stand.items.flatMap((i) => i.personen))].sort((a, b) => a.localeCompare(b));
  const keuzes = [`<option value="alle">Alle personen</option>`,
    ...personen.map((p) => `<option value="${ontsnap(p)}"${stand.persoon === p ? " selected" : ""}>${ontsnap(p)}</option>`)].join("");

  el("filters").innerHTML = `${chips}<select id="persoonkeuze" aria-label="Persoon">${keuzes}</select>`;
}

function soortBadge(i) {
  if (i.bron === "vraag") return `<span class="badge">Vraag aan ${ontsnap(i.personen[0] || "")}</span>`;
  // Uit een gedeelde repo, als dit toestel ook een eigen kluis leest.
  const samen = i.gedeeld && KLUIS ? ` <span class="badge badge-samen">Samen</span>` : "";
  return (i.bron === "afspraak" ? `<span class="badge">Afspraak</span>` : badge(i.categorie)) + samen;
}

function badge(categorie) {
  const naam = categorie || "Zonder";
  // De klasse alleen voor de bekende categorieën: [cat:: ] kan van alles bevatten.
  const klasse = [...CATEGORIEEN, "Beloftes"].includes(naam) ? naam.toLowerCase() : "zonder";
  return `<span class="badge ${klasse}">${ontsnap(naam)}</span>`;
}

// Onder het onderwerp: op wie je wacht (een taak met [wacht:: ] of een
// belofte van de ander) en of ze stilligt.
function wachtRegel(i) {
  const wie = i.wacht || (i.bron === "belofte" ? i.door : null);
  const stil = stilDagen(i);
  const vaak = [!i.af && i.verplaatst >= VAAK_VERPLAATST ? verplaatstTekst(i.verplaatst) : "",
    i.elke ? `elke ${i.elke}` : ""].filter(Boolean).join(" · ");
  return (i.opToestel ? `<div class="stilregel"><span class="op-toestel">wacht op bereik</span></div>` : "") +
    (wie ? `<div class="wachtregel">Wacht op ${ontsnap(wie)}</div>` : "") +
    (stil || vaak ? `<div class="stilregel">${[stil && stilTekst(stil), vaak].filter(Boolean).join(" · ")}</div>` : "");
}

function toonTabel() {
  const lijst = zichtbareItems();
  el("rijen").innerHTML = lijst.map((i) => {
    const index = stand.items.indexOf(i);
    const t = toestand(i.termijn);
    const datum = i.termijn
      ? `${korteDatum(i.termijn)}<span class="datum-zacht">${relatief(i.termijn)}</span>`
      : "—";
    const meta = [
      soortBadge(i),
      i.termijn ? `<span class="${t}">${korteDatum(i.termijn)} · ${relatief(i.termijn)}</span>` : "",
      i.personen.length ? `<span>${ontsnap(i.personen.join(", "))}</span>` : "",
    ].join("");
    return `<tr data-item="${index}">
      <td><div class="onderwerp">${ontsnap(i.onderwerp)}</div>${wachtRegel(i)}<div class="mobiel-meta">${meta}</div></td>
      <td class="kol-cat">${soortBadge(i)}</td>
      <td class="kol-persoon">${ontsnap(i.personen.join(", ")) || "—"}</td>
      <td class="kol-datum ${t}">${datum}</td>
    </tr>`;
  }).join("");
  el("leeg").hidden = lijst.length > 0;
  el("tabel").hidden = lijst.length === 0;
}

// --- tonen: kalender -----------------------------------------------------------------------

function itemsOp(dag) {
  return stand.items
    .filter((i) => !i.af && i.termijn === dag)
    .sort((a, b) => (a.bron === b.bron ? 0 : a.bron === "afspraak" ? -1 : 1));
}

function stipSoort(i) {
  return { afspraak: "afspraak", bns: "bns" }[i.bron] || "termijn";
}

// Achter de soort, bij wat nog niet in de kluis staat.
function opToestelLabel(i) {
  return i.opToestel ? ` · <span class="op-toestel">wacht op bereik</span>` : "";
}

function soortInKalender(i) {
  return soortZonderLabel(i) + opToestelLabel(i);
}

function soortZonderLabel(i) {
  if (i.bron === "afspraak") return "Afspraak";
  if (i.bron === "bns") return `Werklijst BNS · ${opmaak(i.sectie)}`;
  if (i.bron === "belofte") return `Belofte · ${i.door ? `door ${ontsnap(i.door)}` : "van jou"} · ${ontsnap(i.personen.join(", "))}`;
  return `Einddatum taak · ${ontsnap(i.categorie || "Zonder")}${i.wacht ? ` · wacht op ${ontsnap(i.wacht)}` : ""}`;
}

function toonKalender() {
  const eerste = stand.maand;
  el("maandnaam").textContent = `${MAANDEN[eerste.getMonth()]} ${eerste.getFullYear()}`;

  // Begin op de maandag van de eerste week.
  const start = new Date(eerste);
  start.setDate(1 - ((eerste.getDay() + 6) % 7));
  const vandaagISO = iso(vandaag());

  const dagen = [];
  for (let n = 0; n < 42; n++) {
    const dag = new Date(start);
    dag.setDate(start.getDate() + n);
    if (n >= 35 && dag.getMonth() !== eerste.getMonth()) break;
    const sleutel = iso(dag);
    const items = itemsOp(sleutel);
    const stippen = items.slice(0, 6)
      .map((i) => `<i class="stip ${stipSoort(i)}"></i>`).join("");
    const klassen = [
      "dag",
      dag.getMonth() !== eerste.getMonth() ? "buiten" : "",
      sleutel === vandaagISO ? "vandaag" : "",
      sleutel === stand.gekozenDag ? "gekozen" : "",
    ].join(" ");
    dagen.push(`<button type="button" class="${klassen}" data-dag="${sleutel}">
      <span>${dag.getDate()}</span><span class="stippen">${stippen}</span></button>`);
  }
  el("maand").innerHTML = dagen.join("");

  const gekozen = vanISO(stand.gekozenDag);
  el("dagtitel").textContent =
    `${DAGEN_VOLUIT[gekozen.getDay()]} ${gekozen.getDate()} ${MAANDEN[gekozen.getMonth()]}`;
  const items = itemsOp(stand.gekozenDag);
  el("daglijst").innerHTML = items.length
    ? items.map((i) => `<li class="${stipSoort(i)}" data-item="${stand.items.indexOf(i)}">
        <div class="soort">${soortInKalender(i)}</div>
        <div>${ontsnap(i.onderwerp)}</div></li>`).join("")
    : `<li class="leeg">Niets op deze dag.</li>`;
}

// --- voorbereiding op een afspraak -----------------------------------------------------
//
// Bij een afspraak die naar iemand in mensen/ linkt: wat er bij die persoon
// openstaat, en wanneer die laatst in een opname of in het dagboek voorkwam.
// De opnames en dagnotities worden pas gelezen als je op de afspraak tikt.

const MAX_OPNAMES = 15;
const MAX_DAGNOTITIES = 30;

// Eén aanvraag voor de lijst van alle bestanden in de kluis.
function boom(sleutel) {
  if (!KLUIS) return Promise.resolve([]);
  if (!stand.boom) {
    stand.boom = fetch(`https://api.github.com/repos/${KLUIS.eigenaar}/${KLUIS.repo}/git/trees/${KLUIS.tak}?recursive=1`,
      { headers: koppen(sleutel), cache: "no-store" })
      .then((a) => {
        if (!a.ok) throw new Error(`De lijst met bestanden kon niet gelezen worden (${a.status}).`);
        return a.json();
      })
      .then((j) => j.tree.filter((b) => b.type === "blob").map((b) => b.path));
    stand.boom.catch(() => { stand.boom = null; });
  }
  return stand.boom;
}

function leesLui(pad, sleutel) {
  if (!stand.bestanden.has(pad)) {
    const belofte = vraagGitHub(pad, sleutel);
    stand.bestanden.set(pad, belofte);
    belofte.catch(() => stand.bestanden.delete(pad));
  }
  return stand.bestanden.get(pad);
}

// Hoofdletters en accenten tellen niet mee bij het vergelijken van namen.
function plat(tekst) {
  return tekst.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function bevatWoord(tekst, woord) {
  const veilig = plat(woord).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}])${veilig}([^\\p{L}]|$)`, "u").test(plat(tekst));
}

function linktNaar(tekst, bestand) {
  const p = stand.personen.get(bestand);
  const doelen = [bestand, ...(p ? p.aliassen : [])].map(plat);
  for (const [, doel] of tekst.matchAll(/\[\[([^\]|#]+)/g)) {
    if (doelen.includes(plat(doel.split("/").pop().trim()))) return true;
  }
  return false;
}

// Komt deze persoon voor in het veld "met:" van een opname? Een link, de
// volledige naam, een alias, of de voornaam als niemand anders in mensen/ die heeft.
function staatInMet(met, bestand) {
  if (linktNaar(met, bestand)) return true;
  const p = stand.personen.get(bestand);
  if (!p) return false;
  if (bevatWoord(met, p.titel)) return true;
  if (p.aliassen.some((a) => bevatWoord(met, a.replace(/-/g, " ")))) return true;
  const zelfde = [...stand.personen.values()].filter((q) => plat(q.voornaam) === plat(p.voornaam)).length;
  return zelfde === 1 && bevatWoord(met, p.voornaam);
}

function veld(voorwerk, naam) {
  const m = voorwerk.match(new RegExp(`^${naam}:[ \\t]*(.*)$`, "m"));
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
}

const DATUM_IN_PAD = /(\d{4}-\d{2}-\d{2})[^/]*\.md$/;

// Leest de bestanden van nieuw naar oud, vijf tegelijk, tot er één past.
async function eersteTreffer(paden, sleutel, past) {
  for (let i = 0; i < paden.length; i += 5) {
    const stuk = paden.slice(i, i + 5);
    const teksten = await Promise.all(stuk.map((p) => leesLui(p, sleutel).catch(() => null)));
    for (let n = 0; n < stuk.length; n++) {
      if (teksten[n] === null) continue;
      const treffer = past(stuk[n], teksten[n]);
      if (treffer) return treffer;
    }
  }
  return null;
}

function nieuwsteEerst(paden, patroon, max) {
  return paden.filter((p) => patroon.test(p) && DATUM_IN_PAD.test(p))
    .sort((a, b) => b.match(DATUM_IN_PAD)[1].localeCompare(a.match(DATUM_IN_PAD)[1]) || b.localeCompare(a))
    .slice(0, max);
}

function laatstGezien(bestand, sleutel) {
  if (stand.gezien.has(bestand)) return stand.gezien.get(bestand);
  const belofte = boom(sleutel).then(async (paden) => {
    const opnames = nieuwsteEerst(paden, /^inbox\/opnames\/[^/]+\.md$/, MAX_OPNAMES);
    const dagnotities = nieuwsteEerst(paden, /^dagboek\/.*\d{4}-\d{2}-\d{2}\.md$/, MAX_DAGNOTITIES);
    const [opname, dagboek] = await Promise.all([
      eersteTreffer(opnames, sleutel, (pad, tekst) => {
        const voorwerk = (tekst.match(/^---\n([\s\S]*?)\n---/) || [, ""])[1];
        const met = veld(voorwerk, "met");
        if (!met || !staatInMet(met, bestand)) return null;
        return {
          pad,
          datum: veld(voorwerk, "datum").match(/\d{4}-\d{2}-\d{2}/)?.[0] || pad.match(DATUM_IN_PAD)[1],
          tijd: veld(voorwerk, "tijd"),
          onderwerp: veld(voorwerk, "onderwerp"),
          onbevestigd: veld(voorwerk, "status") === "onbevestigd",
        };
      }),
      eersteTreffer(dagnotities, sleutel, (pad, tekst) =>
        linktNaar(tekst, bestand) ? { pad, datum: pad.match(DATUM_IN_PAD)[1] } : null),
    ]);
    return { opname, dagboek, opnamesGelezen: opnames.length, dagnotitiesGelezen: dagnotities.length };
  });
  stand.gezien.set(bestand, belofte);
  belofte.catch(() => stand.gezien.delete(bestand));
  return belofte;
}

function gezienHtml(r) {
  const regels = [];
  if (r.opname) {
    const o = r.opname;
    const wanneer = `${korteDatum(o.datum)}${o.tijd ? ` om ${ontsnap(o.tijd)}` : ""} (${relatiefTerug(o.datum)})`;
    regels.push(`<li><div class="soort">Laatste opname${o.onbevestigd ? " · onbevestigd" : ""}</div>
      <div>${wanneer}${o.onderwerp ? ` — ${opmaak(o.onderwerp)}` : ""}</div>
      <div class="zacht klein">${ontsnap(o.pad.split("/").pop())}</div></li>`);
  }
  if (r.dagboek) {
    regels.push(`<li><div class="soort">Laatst vermeld in je dagboek</div>
      <div>${korteDatum(r.dagboek.datum)} (${relatiefTerug(r.dagboek.datum)})</div></li>`);
  }
  if (!regels.length) {
    return `<li class="leeg">Niets gevonden in de laatste ${r.opnamesGelezen} opnames of ${r.dagnotitiesGelezen} dagnotities.</li>`;
  }
  return regels.join("");
}

function relatiefTerug(tekst) {
  const dagen = -dagenTot(tekst);
  if (dagen === 0) return "vandaag";
  if (dagen === 1) return "gisteren";
  if (dagen < 0) return relatief(tekst);
  return `${dagen} dagen geleden`;
}

function itemRegel(i) {
  const datum = i.termijn ? ` · <span class="${toestand(i.termijn)}">${korteDatum(i.termijn)}, ${relatief(i.termijn)}</span>` : "";
  const wie = i.bron === "belofte" && i.door ? ` · door ${ontsnap(i.door)}`
    : i.wacht ? ` · wacht op ${ontsnap(i.wacht)}` : "";
  return `<li data-item="${stand.items.indexOf(i)}"><div class="soort">${i.bron === "belofte" ? "Belofte" : `Taak · ${ontsnap(i.categorie || "Zonder")}`}${wie}${datum}</div>
    <div>${ontsnap(i.onderwerp)}</div></li>`;
}

// Gaat een afspraak over BNS? Als ze "BNS" noemt, of gelinkt is aan iemand
// wiens notitie "bedrijf: BNS…" heeft.
function gaatOverBns(afspraak) {
  if (afspraak.bron !== "afspraak") return false;
  if (/(^|[^\p{L}])BNS([^\p{L}]|$)/u.test(kaal(`${afspraak.tekst} ${afspraak.herkomst || ""}`))) return true;
  return afspraak.bestanden.some((b) => /^bns/i.test((stand.personen.get(b) || {}).bedrijf || ""));
}

const BNS_IN_VOORBEREIDING = 10;

function bnsVoorbereiding() {
  const punten = stand.items.filter((i) => i.bron === "bns" && !i.af)
    .sort((a, b) => (a.termijn || "9999").localeCompare(b.termijn || "9999"));
  const lijst = punten.slice(0, BNS_IN_VOORBEREIDING).map((i) => `<li data-item="${stand.items.indexOf(i)}">
      <div class="soort">${opmaak(i.sectie)}${i.termijn ? ` · <span class="${toestand(i.termijn)}">${korteDatum(i.termijn)}, ${relatief(i.termijn)}</span>` : ""}</div>
      <div>${ontsnap(i.onderwerp)}</div></li>`).join("") || `<li class="leeg">Geen punten met een datum op de werklijst.</li>`;
  return `<section class="voorbereiding">
      <h3>Voorbereiding · Werklijst BNS</h3>
      <ul class="notitielijst klikbaar">${lijst}</ul>
      ${punten.length > BNS_IN_VOORBEREIDING ? `<p class="zacht klein">En nog ${punten.length - BNS_IN_VOORBEREIDING} punten.</p>` : ""}
      <a href="#bns" class="knop-link">De hele werklijst</a>
    </section>`;
}

function toonVoorbereiding(afspraak) {
  const doel = el("voorbereiding");
  const bestanden = afspraak.bron === "afspraak" ? afspraak.bestanden : [];
  const bns = gaatOverBns(afspraak) && Boolean(stand.werklijst);
  doel.hidden = bestanden.length === 0 && !bns;
  if (doel.hidden) { doel.innerHTML = ""; return; }
  const sleutel = leesSleutel();
  doel.innerHTML = bestanden.map((bestand) => {
    const p = stand.personen.get(bestand);
    const open = openTaken().filter((i) => i.bij === bestand || i.bestanden.includes(bestand));
    const beloftes = open.filter((i) => i.bron === "belofte");
    const taken = open.filter((i) => i.bron === "taak");
    const vragen = stand.items.filter((i) => i.bron === "vraag" && !i.af && i.bij === bestand);
    const vragenHtml = vragen.map((i) => `<li data-item="${stand.items.indexOf(i)}"><div>${opmaak(i.tekst)}</div>` +
      (i.notities.length ? `<div class="soort">${i.notities.length === 1 ? "één notitie" : `${i.notities.length} notities`}</div>` : "") + "</li>").join("")
      || `<li class="leeg">Nog geen vragen.</li>`;
    const lijst = (items, leeg) => items.length
      ? items.sort((a, b) => (a.termijn || "9999").localeCompare(b.termijn || "9999")).map(itemRegel).join("")
      : `<li class="leeg">${leeg}</li>`;
    return `<section class="voorbereiding">
      <h3>Voorbereiding · ${ontsnap(p ? p.titel : bestand)}</h3>
      <h4>Laatst gezien</h4>
      <ul class="notitielijst" data-gezien="${ontsnap(bestand)}"><li class="leeg">Bezig met zoeken…</li></ul>
      <h4>Vragen</h4>
      <ul class="notitielijst klikbaar">${vragenHtml}</ul>
      <form class="wachtformulier vraagformulier" data-vraag-bij="${ontsnap(bestand)}">
        <input autocomplete="off" required aria-label="Vraag aan ${ontsnap(p ? p.voornaam : bestand)}" placeholder="Vraag aan ${ontsnap(p ? p.voornaam : bestand)}…">
        <button type="submit" class="knop">Toevoegen</button>
      </form>
      <h4>Beloftes</h4>
      <ul class="notitielijst klikbaar">${lijst(beloftes, "Geen open beloftes.")}</ul>
      <h4>Taken</h4>
      <ul class="notitielijst klikbaar">${lijst(taken, "Geen open taken met deze persoon.")}</ul>
      <button type="button" class="knop-link" data-belofte-bij="${ontsnap(bestand)}">+ Belofte bij ${ontsnap(p ? p.voornaam : bestand)}</button>
    </section>`;
  }).join("") + (bns ? bnsVoorbereiding() : "");
  for (const bestand of bestanden) {
    const vak = () => doel.querySelector(`[data-gezien="${CSS.escape(bestand)}"]`);
    laatstGezien(bestand, sleutel)
      .then((r) => { if (vak()) vak().innerHTML = gezienHtml(r); })
      .catch((fout) => { if (vak()) vak().innerHTML = `<li class="leeg">${ontsnap(fout.message)}</li>`; });
  }
}

// --- scherm Vandaag -------------------------------------------------------------------
//
// Waarmee de app opent: wat te laat is, wat vandaag en deze week afloopt, en de
// beloftes die je zelf deed. Taken en beloftes, plus de afspraken van vandaag en
// deze week. Een tik opent het gewone detailpaneel.

function vandaagRegel(i) {
  const datum = i.termijn
    ? ` · <span class="${toestand(i.termijn)}">${korteDatum(i.termijn)}, ${relatief(i.termijn)}</span>`
    : "";
  const stil = stilDagen(i);
  const vaak = !i.af && i.verplaatst >= VAAK_VERPLAATST;
  return `<li class="${stipSoort(i)}" data-item="${stand.items.indexOf(i)}">
    <div class="soort">${soortInKalender(i)}${datum}${stil ? ` · <span class="stil">${stilTekst(stil)}</span>` : ""}${vaak ? ` · <span class="stil">${verplaatstTekst(i.verplaatst)}</span>` : ""}</div>
    <div>${ontsnap(i.onderwerp)}</div></li>`;
}

function vandaagBlok(titel, soort, items, leeg, uitleg = "") {
  const lijst = items.length
    ? items.map(vandaagRegel).join("")
    : `<li class="leeg">${leeg}</li>`;
  return `<div class="kaart vandaag-blok ${soort}">
    <h2>${titel} <span class="aantal">${items.length}</span></h2>
    ${uitleg ? `<p class="zacht uitleg">${uitleg}</p>` : ""}
    <ul class="daglijst">${lijst}</ul></div>`;
}

// --- na een afspraak -------------------------------------------------------------------------
//
// Afspraken van de voorbije dagen die nog openstaan, en die van vandaag
// waarvan het uur voorbij is: wat werd er beloofd, wat was het antwoord op je
// vragen, hoe was het? Tot je de afspraak afvinkt.

const NA_AFSPRAAK_DAGEN = 7;

function isVoorbij(i, nu = new Date()) {
  if (i.bron !== "afspraak" || i.af || !i.termijn) return false;
  const dagen = dagenTot(i.termijn);
  if (dagen < 0) return dagen >= -NA_AFSPRAAK_DAGEN;
  if (dagen > 0) return false;
  const uur = uurUitTekst(i.tekst);
  if (!uur) return false;
  const [u, m] = uur.tot || [uur.van[0] + 1, uur.van[1]];
  return nu.getHours() * 60 + nu.getMinutes() >= u * 60 + m;
}

function naAfspraakBlok() {
  const voorbij = stand.items.filter((i) => isVoorbij(i)).sort((a, b) => b.termijn.localeCompare(a.termijn));
  if (!voorbij.length) return "";
  return `<div class="kaart vandaag-blok na-afspraak">
    <h2>Na een afspraak <span class="aantal">${voorbij.length}</span></h2>
    <p class="zacht uitleg">Wat werd er beloofd, wat waren de antwoorden, hoe was het? Vink de afspraak af als alles genoteerd is.</p>
    <ul class="daglijst">${voorbij.map((i) => {
      const index = stand.items.indexOf(i);
      const personen = i.bestanden.filter((b) => stand.personen.has(b));
      const vragen = stand.items.filter((v) => v.bron === "vraag" && !v.af && personen.includes(v.bij)).length;
      const knop = (actie, tekst, extra = "") =>
        `<button type="button" class="knop knop-tweede" data-na="${index}" data-actie="${actie}"${extra}>${ontsnap(tekst)}</button>`;
      return `<li class="afspraak"><div class="soort">${korteDatum(i.termijn)}, ${relatief(i.termijn)}</div>
        <div>${ontsnap(i.onderwerp)}</div>
        <div class="twijfel-knoppen">
          ${personen.map((b) => knop("belofte", `Belofte bij ${stand.personen.get(b).voornaam}`, ` data-bestand="${ontsnap(b)}"`)).join("")}
          ${vragen ? knop("open", vragen === 1 ? "1 vraag beantwoorden" : `${vragen} vragen beantwoorden`) : ""}
          ${knop("gedachte", "Hoe was het?")}
          ${knop("af", "✓ Afvinken")}
        </div></li>`;
    }).join("")}</ul></div>`;
}

function naAfspraakActie(index, actie, bestand) {
  const i = stand.items[index];
  if (!i) return;
  if (actie === "belofte") openBelofte(bestand);
  else if (actie === "open") openDetail(index);
  else if (actie === "af") afvinken(index);
  else if (actie === "gedachte") {
    openGedachte();
    const begin = `Na ${i.onderwerp} (${korteDatum(i.termijn)}): `;
    if (!el("gedachte-tekst").value.trim()) el("gedachte-tekst").value = begin;
    const veld = el("gedachte-tekst");
    veld.setSelectionRange(veld.value.length, veld.value.length);
  }
}

function toonVandaag() {
  const nu = vandaag();
  el("vandaag-titel").textContent = `${DAGEN_VOLUIT[nu.getDay()]} ${nu.getDate()} ${MAANDEN[nu.getMonth()]}`;

  const opDatum = (a, b) => a.termijn.localeCompare(b.termijn) ||
    (a.bron === b.bron ? 0 : a.bron === "afspraak" ? -1 : 1);
  const metTermijn = [...openTaken(), ...openAfspraken()].filter((i) => i.termijn);
  const teLaat = openTaken().filter((i) => i.termijn && dagenTot(i.termijn) < 0).sort(opDatum);
  const vandaagItems = metTermijn.filter((i) => dagenTot(i.termijn) === 0).sort(opDatum);
  const week = metTermijn.filter((i) => dagenTot(i.termijn) >= 1 && dagenTot(i.termijn) <= 7).sort(opDatum);

  // Beloftes die je deed: zonder [door:: ]. Wat hierboven al staat, komt niet nog eens.
  const getoond = new Set([...teLaat, ...vandaagItems, ...week]);
  const eigen = openTaken()
    .filter((i) => i.bron === "belofte" && !i.door && !getoond.has(i))
    .sort((a, b) => (a.termijn || "9999").localeCompare(b.termijn || "9999"));

  // Waar je op wacht: taken met [wacht:: ] en beloftes van de ander, ook als
  // het nog niet afloopt. Wat hierboven al staat, komt niet nog eens.
  const wachten = openTaken()
    .filter((i) => (i.wacht || (i.bron === "belofte" && i.door)) && !getoond.has(i))
    .sort((a, b) => (a.termijn || "9999").localeCompare(b.termijn || "9999"));

  // Twee kolommen die elk naar beneden lopen: links wat afloopt, rechts de
  // beloftes en waar je op wacht. Op de gsm staan ze onder elkaar.
  const elders = "Die met een termijn tot over een week staan bij Te laat, Vandaag of Deze week.";
  const twijfels = stand.twijfels || [];
  el("twijfels").hidden = !twijfels.length;
  el("twijfels").innerHTML = twijfels.length ? `<div class="kaart vandaag-blok twijfels">
    <h2>Na te kijken uit de app <span class="aantal">${twijfels.length}</span></h2>
    <p class="zacht uitleg">Wat de automatische ronde niet zeker wist. Kies, of laat het zo.</p>
    <ul class="daglijst">${twijfels.map((t, k) => `<li><div class="soort">${ontsnap(t.soort)}${t.pad ? ` · ${ontsnap(t.pad)}` : ""}</div>
      <div>${ontsnap(twijfelZin(t))}</div>${t.tekst && t.soort !== "anders" ? `<div class="zacht klein">${ontsnap(t.tekst)}</div>` : ""}
      <div class="twijfel-knoppen">${twijfelKnoppen(t, k)}</div></li>`).join("")}</ul></div>` : "";
  el("na-afspraak").innerHTML = naAfspraakBlok();
  el("na-afspraak").hidden = !el("na-afspraak").innerHTML;
  el("vandaag-blokken").innerHTML = `<div class="vandaag-kolom">${[
    vandaagBlok("Te laat", "te-laat", teLaat, "Niets te laat."),
    vandaagBlok("Vandaag", "vandaag", vandaagItems, "Niets dat vandaag afloopt."),
    vandaagBlok("Deze week", "week", week, "Niets in de komende zeven dagen."),
  ].join("")}</div><div class="vandaag-kolom">${[
    vandaagBlok("Beloftes die je deed", "beloftes", eigen, "Geen andere open beloftes van jou.",
      `Open beloftes uit <code>mensen/</code> zonder <code>[door:: ]</code>. ${elders}`),
    vandaagBlok("Wachten op een ander", "wachten", wachten, "Je wacht op niemand anders.",
      `Taken met <code>[wacht:: ]</code> en beloftes met <code>[door:: ]</code>. ${elders}`),
  ].join("")}</div>`;
}

// --- detailpaneel ------------------------------------------------------------------------

function openDetail(index) {
  const i = stand.items[index];
  if (!i) return;
  el("detail-melding").innerHTML = "";
  // De blokken zijn dichtgeklapt bij een ander item; blijft het hetzelfde
  // (na een notitie of een verplaatsing), dan blijven ze zoals ze waren.
  const sleutel = `${i.pad}#${i.regelnummer}`;
  if (el("detail").dataset.sleutel !== sleutel) {
    ["notities-blok", "verplaats-blok", "wacht-blok", "bewerk-blok", "verwijder-blok"].forEach((id) => { el(id).open = false; });
  }
  el("detail").dataset.sleutel = sleutel;
  el("detail-cat").innerHTML = soortBadge(i);
  el("detail-titel").textContent = i.onderwerp;
  el("detail-datum").textContent = (i.termijn ? `${korteDatum(i.termijn)} (${relatief(i.termijn)})` : "—") +
    (i.elke ? `, herhaalt elke ${i.elke}` : "");
  el("detail-persoon").textContent = i.personen.join(", ") || "—";
  const metBeweging = i.bron === "taak" || i.bron === "belofte";
  el("detail-bewogen-titel").hidden = el("detail-bewogen").hidden = !metBeweging;
  el("detail-bewogen").textContent = !i.bewogen ? "geen datum gevonden"
    : `${korteDatum(i.bewogen)} (${relatiefTerug(i.bewogen)})${stilDagen(i) ? `, ${stilTekst(stilDagen(i))}` : ""}`;
  el("detail-bewogen").classList.toggle("stil", stilDagen(i) > 0);
  el("detail-verplaatst-titel").hidden = el("detail-verplaatst").hidden = !i.verplaatst;
  el("detail-verplaatst").textContent = i.verplaatst ? verplaatstTekst(i.verplaatst) +
    (i.verplaatst >= VAAK_VERPLAATST ? ". Anders aanpakken, aan iemand geven, of verwijderen?" : "") : "";
  el("detail-verplaatst").classList.toggle("stil", i.verplaatst >= VAAK_VERPLAATST);
  el("detail-bron").textContent = `${padInZin(i.pad)}, ${i.regelnummer ? `regel ${i.regelnummer}` : kaal(i.sectie || "")}` +
    (i.bron === "bns" ? " — alleen lezen, bijwerken in Obsidian" : "");
  el("detail-tekst").innerHTML = opmaak(i.tekst);
  el("detail-herkomst").innerHTML = (i.herkomst ? opmaak(i.herkomst) : "—") +
    (i.opToestel ? ` <span class="op-toestel">(wacht op bereik: nog niet in de kluis)</span>` : "");
  el("afvinken").hidden = !AFVINK_BERICHT[i.bron] || i.af;
  el("naar-agenda").hidden = i.bron !== "afspraak" || i.af || !i.termijn;
  // Koppelen zet een link naar mensen/ in de eigen kluis: niet in een gedeelde repo.
  const kanKoppelen = (i.bron === "afspraak" || i.bron === "taak") && !i.af && !i.gedeeld;
  const losseNamen = kanKoppelen ? vindNamen(kaalBlok(i)) : [];
  el("koppelen").hidden = !kanKoppelen;
  el("koppelen").innerHTML = losseNamen.map((g) =>
    `<button type="button" class="knop knop-tweede" data-koppel-naam="${ontsnap(g.naam)}" data-koppel-bestand="${ontsnap(g.bestand)}">Koppelen aan ${ontsnap(g.naam)}</button>`).join("") +
    (kanKoppelen ? `<button type="button" class="knop-link" data-nieuwe-persoon>+ Notitie voor iemand nieuw</button>` : "");
  el("koppelen").dataset.item = String(index);
  el("nabellen").hidden = i.bron !== "belofte" || i.af || !i.door;
  el("nabellen").dataset.item = String(index);
  el("nabellen").classList.toggle("dringend", Boolean(i.termijn) && dagenTot(i.termijn) < 0);
  el("naar-agenda").dataset.item = String(index);
  el("afvinken").disabled = false;
  el("afvinken").dataset.item = String(index);
  // Een vraag beantwoord je met een eigen blok, met het antwoord erbij.
  const isVraag = i.bron === "vraag" && !i.af;
  if (isVraag) el("afvinken").hidden = true;
  el("antwoordformulier").hidden = !isVraag;
  el("antwoordveld").value = "";
  el("antwoordformulier").dataset.item = String(index);
  const isTaak = i.bron === "taak" && !i.af;
  const verplaatsbaar = ["taak", "belofte", "afspraak"].includes(i.bron) && !i.af;
  el("verplaats-blok").hidden = !verplaatsbaar;
  el("verplaatsformulier").dataset.item = String(index);
  el("verplaats-datum").value = i.termijn || "";
  toonVerplaatsKeuzes();
  el("verplaats-reden").value = "";
  el("verplaats-titel").textContent = i.bron === "afspraak" ? "Afspraak verplaatsen"
    : i.termijn ? "Einddatum verplaatsen" : "Einddatum geven";
  el("verplaats-uitleg").textContent = `In ${i.pad} krijgt [due:: ] de nieuwe datum, en onderaan komt een notitie ` +
    "met de oude en de nieuwe datum en je opmerking, letterlijk." +
    (i.bron === "afspraak" ? " Het uur staat in de tekst; dat pas je aan met Afspraak bewerken." : "");
  const isBelofte = i.bron === "belofte" && !i.af;
  el("bewerk-blok").hidden = !BEWERK_BERICHT[i.bron] || i.af;
  el("bewerk-titel").textContent = { taak: "Taak bewerken", belofte: "Belofte bewerken", afspraak: "Afspraak bewerken",
    vraag: "Vraag bewerken" }[i.bron] || "";
  el("bewerk-tekst").value = i.tekst || "";
  el("bewerk-cat-blok").hidden = !isTaak;
  el("bewerk-categorie").value = CATEGORIEEN.includes(i.categorie) ? i.categorie : "";
  el("bewerk-elke").value = HERHALINGEN.includes(i.elke) ? i.elke : "";
  el("bewerk-wie-blok").hidden = !isBelofte;
  const persoon = isBelofte ? stand.personen.get(i.bij) : null;
  el("bewerk-ander").textContent = `${persoon ? persoon.voornaam : i.door || "De ander"} beloofde het`;
  el("bewerk-wie").value = i.door ? "ander" : "ik";
  el("bewerk-reden").value = "";
  el("bewerkformulier").dataset.item = String(index);
  el("verwijder-blok").hidden = !VERWIJDER_KOP[i.bron] || i.af;
  const naam = SOORT_NAAM[i.bron] || "";
  el("verwijder-titel").textContent = `${naam[0] ? naam[0].toUpperCase() : ""}${naam.slice(1)} verwijderen`;
  el("verwijder-uitleg").textContent = `De ${naam} gaat uit de lijst in ${i.pad}. Wat er stond komt er letterlijk ` +
    "in een commentaar onder, met je opmerking, zoals de kluis dat zelf doet." +
    (i.bron === "taak" ? " Bij sessie gaat het mee naar de sessienotitie." : "") +
    (i.bron === "vraag" ? " Kreeg je een antwoord, beantwoord ze dan liever." : " Is ze gedaan, vink ze dan liever af.");
  el("verwijder-reden").value = "";
  el("verwijderformulier").dataset.item = String(index);
  // Notities bij een open taak, belofte of afspraak: tonen en toevoegen.
  el("notities-blok").hidden = !verplaatsbaar && !isVraag;
  el("wacht-blok").hidden = !isTaak;
  el("wacht-stand").textContent = i.wacht ? `Je wacht op ${i.wacht}.` : "Je wacht hier op niemand.";
  el("wacht-kort").textContent = i.wacht || "";
  el("verplaats-kort").textContent = i.termijn ? korteDatum(i.termijn) : "";
  el("notities-aantal").textContent = (i.notities || []).length ? String(i.notities.length) : "";
  el("wachtveld").value = "";
  el("wachtknop").textContent = i.wacht ? "Iemand anders" : "Wacht op";
  el("wacht-weg").hidden = !i.wacht;
  el("wachtformulier").dataset.item = String(index);
  el("notitieknop").dataset.item = String(index);
  // Notities bij een open taak, belofte of afspraak kun je bewerken; de oude
  // tekst blijft eronder.
  const notitiesBewerkbaar = Boolean(NOTITIE_BEWERKT_BERICHT[i.bron]) && !i.af;
  el("notitielijst").dataset.item = String(index);
  el("notitielijst").innerHTML = (i.notities || []).map((n, k) => {
    const { tekst, geschiedenis } = notitieDelen(n.tekst);
    const oud = geschiedenis.map((r) => `<div class="zacht klein">${opmaak(r)}</div>`).join("");
    const knop = notitiesBewerkbaar
      ? ` · <button type="button" class="knop-link klein" data-notitie-bewerk="${k}">Bewerken</button>` +
        ` · <button type="button" class="knop-link klein gevaar" data-notitie-weg="${k}">Verwijderen</button>` : "";
    return `<li data-notitie="${k}"><div class="soort">${ontsnap(n.moment)}${knop}</div>
      <div class="notitie-tekst">${opmaak(tekst).replace(/\n/g, "<br>")}</div>${oud}</li>`;
  }).join("")
    || `<li class="leeg">Nog geen notities.</li>`;
  toonVoorbereiding(i);
  el("detail").hidden = false;
  el("sluier").hidden = false;
}

function verbergSluier() {
  if (["detail", "nieuw", "belofte", "afspraak", "gedachte", "terugblik", "persoon"].every((id) => el(id).hidden)) el("sluier").hidden = true;
}

function sluitDetail() {
  el("detail").hidden = true;
  verbergSluier();
}

// --- naar Outlook en Apple Agenda ---------------------------------------------------------
//
// Een .ics-bestand: beide agenda's lezen het. Het uur komt uit de tekst van de
// afspraak ("om 14u", "10u30", "14:30", "van 10 tot 12 uur"); zonder uur wordt
// het een afspraak voor de hele dag. Zonder einduur duurt ze een uur.

// Geeft { van: [uur, minuut], tot: [uur, minuut] | null } of null. Een tijd is
// "14u", "14 uur", "10u30", "14:30" of "14.30u"; een los getal niet. Twee
// tijden met "tot" of een streepje ertussen zijn een begin en een einde.
function uurUitTekst(tekst) {
  const t = kaal(tekst).toLowerCase();
  const tijden = [];
  for (const m of t.matchAll(/\b(\d{1,2})(?:([:.u])(\d{2}))?\s*(uur|u)?(?![\w:])/g)) {
    const [, u, teken, min, achter] = m;
    if (!achter && teken !== ":" && teken !== "u") continue;
    const uur = Number(u);
    const minuut = Number(min || 0);
    if (uur > 23 || minuut > 59) continue;
    tijden.push([uur, minuut]);
  }
  // Een begin zonder "u", zoals "van 10 tot 12 uur": het eerste getal telt mee.
  const reeks = t.match(/\b(?:van\s+)?(\d{1,2})(?:[:.u](\d{2}))?\s*(?:u|uur)?\s*(?:tot|-|–)\s*(\d{1,2})(?:[:.u](\d{2}))?\s*(?:u|uur)\b/)
    || t.match(/\b(\d{1,2})[:.u](\d{2})\s*(?:u|uur)?\s*(?:tot|-|–)\s*(\d{1,2})[:.u](\d{2})\b/)
    || t.match(/\b(\d{1,2})(?:[:.u](\d{2}))?\s*(?:u|uur)\s*(?:tot|-|–)\s*(\d{1,2})(?:[:.u](\d{2}))?(?![\w:])/);
  if (reeks) {
    const van = [Number(reeks[1]), Number(reeks[2] || 0)];
    const tot = [Number(reeks[3]), Number(reeks[4] || 0)];
    const goed = ([u, m]) => u <= 23 && m <= 59;
    if (goed(van) && goed(tot) && tot[0] * 60 + tot[1] > van[0] * 60 + van[1]) return { van, tot };
  }
  return tijden.length ? { van: tijden[0], tot: null } : null;
}

function icsTekst(tekst) {
  return tekst.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

// Regels langer dan 75 bytes lopen verder op een regel die met een spatie begint.
function icsVouw(regel) {
  const delen = [];
  let huidig = "";
  let bytes = 0;
  for (const teken of regel) {
    const lengte = new TextEncoder().encode(teken).length;
    if (bytes + lengte > (delen.length ? 74 : 75)) { delen.push(huidig); huidig = ""; bytes = 0; }
    huidig += teken;
    bytes += lengte;
  }
  delen.push(huidig);
  return delen.join("\r\n ");
}

// Een vaste UID per afspraak, uit het bestand en haar eerste regel, zodat
// dezelfde afspraak twee keer inlezen ze bijwerkt in plaats van verdubbelt.
function icsUid(i) {
  let h = 5381;
  for (const t of `${i.pad}\n${i.eersteRegel}`) h = ((h * 33) ^ t.codePointAt(0)) >>> 0;
  return `${h.toString(36)}-${i.termijn}@cofour`;
}

const HERINNER_MINUTEN = 15;
const HERINNER_UUR_HELE_DAG = 8;

const ICS_TIJDZONE = [
  "BEGIN:VTIMEZONE", "TZID:Europe/Brussels",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST",
  "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET",
  "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "END:VTIMEZONE",
];

function icsGebeurtenis(i, gemaakt) {
  const dag = i.termijn.replace(/-/g, "");
  const uur = uurUitTekst(i.tekst);
  const twee = (n) => String(n).padStart(2, "0");
  const tijd = ([u, m]) => `${dag}T${twee(u)}${twee(m)}00`;
  let wanneer;
  if (uur) {
    const tot = uur.tot || [uur.van[0] + 1, uur.van[1]];
    const eind = tot[0] >= 24 ? "T235900" : null;
    wanneer = [`DTSTART;TZID=Europe/Brussels:${tijd(uur.van)}`,
      `DTEND;TZID=Europe/Brussels:${eind ? `${dag}${eind}` : tijd(tot)}`];
  } else {
    const volgende = vanISO(i.termijn);
    volgende.setDate(volgende.getDate() + 1);
    wanneer = [`DTSTART;VALUE=DATE:${dag}`, `DTEND;VALUE=DATE:${iso(volgende).replace(/-/g, "")}`];
  }
  const beschrijving = [kaal(i.tekst), i.herkomst ? `Herkomst: ${kaal(i.herkomst)}` : "", `Uit ${i.pad} (Cofour)`]
    .filter(Boolean).join("\n");
  // Een herinnering: een kwartier vooraf, of om 8 uur 's ochtends bij een
  // afspraak voor de hele dag (8 uur na het begin van die dag).
  const herinnering = ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsTekst(i.onderwerp)}`,
    uur ? `TRIGGER:-PT${HERINNER_MINUTEN}M` : `TRIGGER:PT${HERINNER_UUR_HELE_DAG}H`, "END:VALARM"];
  return ["BEGIN:VEVENT", `UID:${icsUid(i)}`, `DTSTAMP:${gemaakt}`, ...wanneer,
    `SUMMARY:${icsTekst(i.onderwerp)}`, `DESCRIPTION:${icsTekst(beschrijving)}`, ...herinnering, "END:VEVENT"];
}

function maakIcs(afspraken, nu = new Date()) {
  const gemaakt = nu.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const regels = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Cofour//NL", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    ...ICS_TIJDZONE, ...afspraken.filter((i) => i.termijn).flatMap((i) => icsGebeurtenis(i, gemaakt)), "END:VCALENDAR"];
  return `${regels.map(icsVouw).join("\r\n")}\r\n`;
}

function bewaarIcs(naam, inhoud) {
  const url = URL.createObjectURL(new Blob([inhoud], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = naam;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function bestandsnaam(tekst) {
  return plat(kaal(tekst)).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "afspraak";
}

// Een belofte van een ander nabellen: het formulier voor een nieuwe taak,
// ingevuld met een link naar die persoon en de tekst van de belofte, letterlijk.
// Einddatum morgen; de categorie kies je zelf.
function nabelTaak(i) {
  const p = stand.personen.get(i.bij);
  const wie = p ? `[[${i.bij}|${p.voornaam}]]` : i.door;
  return { tekst: `${wie} aanspreken over de belofte: ${i.tekst}`, categorie: "", termijn: plusDagen(1), wacht: "" };
}

function nabellen(index) {
  const i = stand.items[index];
  if (!i || i.bron !== "belofte" || !i.door) return;
  openNieuw(nabelTaak(i));
}

function afspraakNaarAgenda(index) {
  const i = stand.items[index];
  if (!i || i.bron !== "afspraak" || !i.termijn) return;
  bewaarIcs(`${i.termijn}-${bestandsnaam(i.onderwerp)}.ics`, maakIcs([i]));
  const uur = uurUitTekst(i.tekst);
  meld(uur ? `Agendabestand gemaakt, om ${uur.van[0]}:${String(uur.van[1]).padStart(2, "0")}. Open het om het in je agenda te zetten.`
    : "Agendabestand gemaakt, voor de hele dag: er staat geen uur in de tekst. Open het om het in je agenda te zetten.");
}

function alleAfsprakenNaarAgenda() {
  const komend = openAfspraken().filter((i) => i.termijn && i.termijn >= iso(vandaag()))
    .sort((a, b) => a.termijn.localeCompare(b.termijn));
  if (!komend.length) { meld("Er staan geen komende afspraken in agenda.md."); return; }
  bewaarIcs(`afspraken-${iso(vandaag())}.ics`, maakIcs(komend));
  meld(komend.length === 1 ? "Agendabestand met 1 afspraak gemaakt. Open het om ze in je agenda te zetten."
    : `Agendabestand met ${komend.length} afspraken gemaakt. Open het om ze in je agenda te zetten.`);
}

// --- zoeken -----------------------------------------------------------------------------------
//
// Over alles wat de app gelezen heeft: open, afgevinkt en weggehaald, in
// taken.md, agenda.md, de beloftes in mensen/ en de werklijst van BNS, met de
// notities erbij. Elk woord moet erin staan; hoofdletters en accenten tellen
// niet.

const SOORT_VAN_PAD = (pad) => {
  const binnen = deelPad(pad).pad;
  return binnen === "taken.md" ? "taak" : binnen === "agenda.md" ? "afspraak" : "belofte";
};

// Hetzelfde als plat(), maar teken per teken, zodat de plaatsen gelijk blijven
// en een treffer in de oorspronkelijke tekst aangeduid kan worden.
function platGelijk(tekst) {
  return Array.from(tekst, (t) => { const p = plat(t); return p.length === t.length ? p : t.toLowerCase(); }).join("");
}

// De sessienotities: pas gelezen bij het eerste zoeken, in één aanvraag aan
// GraphQL. Lukt dat niet, dan de nieuwste SESSIES_LOS één voor één.
const SESSIES_LOS = 40;

async function leesSessies(sleutel) {
  if (!KLUIS) return [];
  const blob = "... on Blob { text isTruncated isBinary }";
  try {
    const antwoord = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${sleutel}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query($eigenaar: String!, $repo: String!, $map: String!) { repository(owner: $eigenaar, name: $repo) {
          map: object(expression: $map) { ... on Tree { entries { name type object { ${blob} } } } } } }`,
        variables: { eigenaar: KLUIS.eigenaar, repo: KLUIS.repo, map: `${KLUIS.tak}:sessies` },
      }),
      cache: "no-store",
    });
    const { data } = await antwoord.json();
    const entries = data && data.repository && data.repository.map && data.repository.map.entries;
    if (!entries) throw new Error("GraphQL vond sessies/ niet.");
    return entries.filter((b) => b.type === "blob" && b.name.endsWith(".md") && b.object && b.object.text != null)
      .map((b) => [`sessies/${b.name}`, b.object.text]);
  } catch {
    const map = await vraagGitHub("sessies", sleutel, "map");
    const namen = map.filter((b) => b.name.endsWith(".md")).map((b) => b.name).sort().reverse().slice(0, SESSIES_LOS);
    return Promise.all(namen.map((n) => vraagGitHub(`sessies/${n}`, sleutel).then((t) => [`sessies/${n}`, t]).catch(() => null)))
      .then((r) => r.filter(Boolean));
  }
}

function laadSessies() {
  if (stand.sessies || stand.sessiesBezig) return;
  stand.sessiesBezig = leesSessies(leesSleutel())
    .then((lijst) => { stand.sessies = lijst; })
    .catch(() => { stand.sessies = []; stand.sessiesFout = true; })
    .finally(() => { stand.sessiesBezig = null; if (huidigTab() === "zoeken") toonZoeken(); });
}

// Een sessienotitie als één treffer: haar titel, de datum uit de naam.
function sessieIndex(lijst) {
  return lijst.map(([pad, tekst]) => {
    const kop = tekst.match(/^# (.+)$/m);
    const datum = (pad.match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
    const zonderVoorwerk = tekst.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/^#{1,6}\s+/gm, "");
    return { soort: "sessie", staat: "sessie", datum, titel: kop ? kop[1].trim() : pad.replace(/^sessies\//, ""),
      tekst: kaal(zonderVoorwerk), pad, item: -1 };
  });
}

function zoekIndex() {
  const index = [...sessieIndex(stand.sessies || [])];
  for (const [pad, md] of stand.bronnen) {
    const soort = SOORT_VAN_PAD(pad);
    const bestand = pad.replace(/^mensen\//, "").replace(/\.md$/, "");
    const items = soort === "belofte"
      ? [...leesBeloftes(md, bestand, stand.mensen, true), ...leesVragen(md, bestand, stand.mensen, true)]
      : leesLijst(md, soort, stand.mensen, pad);
    for (const i of items) {
      const open = stand.items.findIndex((j) => !j.af && j.pad === i.pad && j.regelnummer === i.regelnummer);
      const af = i.tekst.match(/✅ (\d{4}-\d{2}-\d{2})/);
      index.push({
        soort: i.bron === "vraag" ? "vraag" : soort,
        staat: i.af ? "af" : "open",
        datum: i.af && af ? af[1] : i.termijn,
        titel: onderwerpVan(i.tekst.replace(/\s*✅ \d{4}-\d{2}-\d{2}/, "")),
        tekst: [kaal(i.tekst), i.herkomst, i.personen.join(" "), i.categorie || "",
          ...(i.notities || []).map((n) => `${n.moment}: ${n.tekst}`)].join("\n"),
        pad,
        item: i.af ? -1 : open,
      });
    }
    // Wat weggehaald werd: de commentaren "<!-- Op … weggehaald" en
    // "<!-- Notitie … weggehaald" (de oudere, met de hand, tellen ook).
    for (const [, inhoud] of md.matchAll(/<!--([\s\S]*?)-->/g)) {
      if (!/weggehaald/.test(inhoud)) continue;
      const tekst = inhoud.replace(/\s+/g, " ").trim();
      const notitie = /^Notitie /.test(tekst);
      const datum = (tekst.match(/weggehaald,? ?(?:op )?(\d{4}-\d{2}-\d{2})/) || tekst.match(/^Op (\d{4}-\d{2}-\d{2})/) || [])[1] || null;
      index.push({ soort: notitie ? "notitie" : soort, staat: "weg", datum, titel: titelVanWeggehaald(tekst), tekst, pad, item: -1 });
    }
  }
  for (const i of stand.items.filter((j) => j.bron === "bns")) {
    index.push({ soort: "bns", staat: "open", datum: i.termijn, titel: i.onderwerp,
      tekst: [kaal(i.tekst), i.sectie || ""].join("\n"), pad: i.pad, item: stand.items.indexOf(i) });
  }
  return index;
}

// Wat er weggehaald werd, als titel: het vinkje na "Wat er stond:", de oude
// tekst van een notitie, of anders wat er na de eerste dubbele punt staat.
function titelVanWeggehaald(tekst) {
  const stond = tekst.match(/Wat er stond: - \[[ xX]\] (.*?)(?: — \d|\s\[\w+::|$)/);
  const was = /^Notitie /.test(tekst) && tekst.match(/\. Was: (.*?)$/);
  const titel = stond ? stond[1] : was ? was[1] : tekst.replace(/^.*?weggehaald[^:]*:\s*/, "");
  return onderwerpVan(titel);
}

function zoek(vraag, index = zoekIndex()) {
  const woorden = plat(vraag).split(/\s+/).filter(Boolean);
  if (!woorden.length) return [];
  const volgorde = { open: 0, af: 1, weg: 2, sessie: 3 };
  return index
    .filter((r) => { const t = plat(`${r.titel}\n${r.tekst}`); return woorden.every((w) => t.includes(w)); })
    .sort((a, b) => volgorde[a.staat] - volgorde[b.staat] ||
      (a.staat === "open" ? (a.datum || "9999").localeCompare(b.datum || "9999") : (b.datum || "").localeCompare(a.datum || "")));
}

// Een stuk tekst rond de eerste treffer, met de woorden aangeduid.
function zoekFragment(tekst, vraag) {
  const woorden = plat(vraag).split(/\s+/).filter(Boolean);
  const vlak = tekst.replace(/\s+/g, " ");
  const gelijk = platGelijk(vlak);
  const eerste = Math.min(...woorden.map((w) => gelijk.indexOf(w)).filter((i) => i >= 0));
  if (!Number.isFinite(eerste)) return "";
  const van = Math.max(0, eerste - 50);
  const tot = Math.min(vlak.length, eerste + 110);
  let stuk = vlak.slice(van, tot);
  const stukGelijk = gelijk.slice(van, tot);
  const plekken = [];
  for (const w of woorden) {
    let i = stukGelijk.indexOf(w);
    while (i !== -1) { plekken.push([i, i + w.length]); i = stukGelijk.indexOf(w, i + w.length); }
  }
  plekken.sort((a, b) => a[0] - b[0]);
  let html = "";
  let plek = 0;
  for (const [a, b] of plekken) {
    if (a < plek) continue;
    html += ontsnap(stuk.slice(plek, a)) + `<mark>${ontsnap(stuk.slice(a, b))}</mark>`;
    plek = b;
  }
  html += ontsnap(stuk.slice(plek));
  return `${van > 0 ? "…" : ""}${html}${tot < vlak.length ? "…" : ""}`;
}

const SOORT_NAAM_ZOEK = { vraag: "Vraag", taak: "Taak", belofte: "Belofte", afspraak: "Afspraak", notitie: "Notitie", bns: "BNS", sessie: "Sessie" };

function toonZoeken() {
  const vraag = stand.zoek;
  if (el("zoekveld").value !== vraag) el("zoekveld").value = vraag;
  const lijst = el("zoekresultaten");
  if (!vraag.trim()) {
    lijst.innerHTML = `<li class="leeg">Typ een woord, een naam of een stuk zin. Afgevinkte en weggehaalde dingen tellen mee.</li>`;
    return;
  }
  laadSessies();
  const treffers = zoek(vraag);
  const sessies = stand.sessiesBezig ? " Bezig met de sessies te lezen…"
    : stand.sessiesFout ? " De sessies konden niet gelezen worden." : "";
  el("zoekaantal").textContent = `${treffers.length ? `${treffers.length} gevonden.` : ""}${sessies}`.trim();
  lijst.innerHTML = treffers.slice(0, 100).map((r) => {
    const staat = r.staat === "sessie" ? (r.datum ? ` · ${korteDatum(r.datum)}` : "")
      : r.staat === "af" ? ` · afgevinkt${r.datum ? ` ${korteDatum(r.datum)}` : ""}`
      : r.staat === "weg" ? ` · weggehaald${r.datum ? ` ${korteDatum(r.datum)}` : ""}`
      : r.datum ? ` · ${korteDatum(r.datum)}` : "";
    return `<li class="zoek-${r.staat}"${r.item >= 0 ? ` data-item="${r.item}"` : ""}>
      <div class="soort">${SOORT_NAAM_ZOEK[r.soort]}${staat} · ${ontsnap(r.pad)}</div>
      <div>${ontsnap(r.titel)}</div>
      <div class="zacht klein">${zoekFragment(r.tekst, vraag)}</div></li>`;
  }).join("") || `<li class="leeg">Niets gevonden.</li>`;
}

// --- tabbladen -----------------------------------------------------------------------------

function huidigTab() {
  return { "#taken": "taken", "#kalender": "kalender", "#bns": "bns", "#zoeken": "zoeken" }[location.hash] || "vandaag";
}

function toon() {
  if (!stand.geladen) return;
  const tab = huidigTab();
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("actief", a.dataset.tab === tab));
  el("paneel-vandaag").hidden = tab !== "vandaag";
  el("paneel-taken").hidden = tab !== "taken";
  el("paneel-kalender").hidden = tab !== "kalender";
  el("paneel-bns").hidden = tab !== "bns";
  el("paneel-zoeken").hidden = tab !== "zoeken";
  el("tegels").hidden = tab !== "taken";
  el("snelformulier").hidden = tab !== "vandaag" && tab !== "taken";
  el("snel-voorbeeld").hidden = el("snelformulier").hidden || !el("snelveld").value.trim();
  if (el("snelformulier").hidden) el("snel-namen").hidden = true;
  if (tab === "vandaag") {
    toonVandaag();
  } else if (tab === "taken") {
    toonTegels();
    toonFilters();
    toonTabel();
  } else if (tab === "kalender") {
    toonKalender();
  } else if (tab === "zoeken") {
    toonZoeken();
  } else {
    toonWerklijst();
  }
}

// --- verloop -----------------------------------------------------------------------

function meld(tekst, fout = false) {
  el("melding").textContent = tekst;
  el("melding").classList.toggle("fout", fout);
}

async function laad() {
  const sleutel = leesSleutel();
  const heeftSleutel = Boolean(sleutel);
  el("sleutel").hidden = heeftSleutel;
  el("tabs").hidden = !heeftSleutel;
  el("vernieuwen").hidden = !heeftSleutel;
  el("zoek-open").hidden = !heeftSleutel;
  el("vergeten").hidden = !heeftSleutel;
  if (heeftSleutel) await bepaalKluizen(sleutel);
  // Gedachten en de werklijst staan in de eigen kluis.
  el("gedachte-open").hidden = !heeftSleutel || !KLUIS;
  document.querySelectorAll('#tabs a[data-tab="bns"]').forEach((a) => { a.hidden = !KLUIS; });
  if (!KLUIS && location.hash === "#bns") location.hash = "#vandaag";
  toonSleutelStand();
  if (!heeftSleutel) {
    ["tegels", "snelformulier", "snel-namen", "snel-voorbeeld", "paneel-vandaag", "paneel-taken", "paneel-kalender", "paneel-bns", "paneel-zoeken"].forEach((id) => (el(id).hidden = true));
    meld("");
    return;
  }

  meld("Bezig met lezen…");
  let gelezen;
  try {
    gelezen = await leesAlles(sleutel);
    toonSleutelStand(); // GitHub kan net de vervaldatum meegegeven hebben
  } catch (fout) {
    // Zonder bereik, of als GitHub hapert: wat laatst gelezen werd. Niet als
    // GitHub de sleutel of de toegang weigert: die kan net ingetrokken zijn,
    // bijvoorbeeld voor een verloren gsm. Dan gaat ook de kopie weg.
    const geweigerd = fout.sleutel || fout.toegang;
    if (geweigerd) wisKopie();
    const kopie = geweigerd ? null : leesKopie();
    toonSleutelStand();
    if (!kopie) { meld(fout.message, true); return; }
    try {
      verwerkGelezen(kopie.gelezen);
    } catch {
      meld(fout.message, true);
      return;
    }
    stand.uitKopie = true;
    const waarom = fout.netwerk ? "Geen bereik." : fout.message;
    meld(`${waarom} Dit is wat ${wanneerGelezen(kopie.moment)} gelezen werd. ` +
      "Wat je nu verandert, wacht op het toestel tot er bereik is.", true);
    toon();
    toonWachtrij();
    return;
  }
  try {
    verwerkGelezen(gelezen);
  } catch (fout) {
    meld(fout.message, true);
    return;
  }
  const nu = new Date();
  stand.uitKopie = false;
  bewaarKopie(gelezen, nu);
  meld(`Gelezen om ${nu.toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit" })}.` +
    stand.onleesbaar.map((g) => ` ${g.fout}`).join(""), stand.onleesbaar.length > 0);
  toon();
  verwerkWachtrij();
}

// Welke repo's dit toestel leest: wat bewaard is, of anders zelf zoeken bij
// GitHub en het bewaren. Lukt zoeken niet (geen bereik, of niets gevonden),
// dan de eigen kluis van vroeger, zonder het te bewaren: de volgende keer
// zoekt de app opnieuw.
async function bepaalKluizen(sleutel) {
  let kluizen = leesKluizen();
  if (!kluizen) {
    meld("Bezig met kijken welke repo's de sleutel mag lezen…");
    try {
      kluizen = await zoekRepos(sleutel);
      if (kluizen) bewaarKluizen(kluizen);
    } catch { /* dan de eigen kluis van vroeger */ }
  }
  zetKluizen(kluizen);
}

// Zet wat leesAlles() gaf (of de kopie ervan) om in de stand van de app.
// De persoonsnotities en de werklijst: lukt er één niet, dan valt alleen die weg.
function verwerkGelezen(gelezen) {
  const { taken, agenda } = gelezen;
  stand.twijfels = leesTwijfels(gelezen.meldingen || "");
  const notities = gelezen.mensen;
  const mensen = new Set(notities.map(([naam]) => naam));
  stand.mensen = mensen;
  let werklijst = null;
  try { werklijst = gelezen.werklijst == null ? null : leesWerklijst(gelezen.werklijst); } catch { /* valt weg */ }

  // Eerst alle namen en aliassen, dan pas de links in de beloftes lezen.
  stand.personen = new Map(notities.map(([naam, t]) => [naam, leesPersoon(t || "", naam)]));
  vulNamen();
  const beloftes = notities.filter(([, t]) => t)
    .map(([naam, t]) => [...leesBeloftes(t, naam, mensen), ...leesVragen(t, naam, mensen)]);
  stand.werklijst = werklijst;
  stand.boom = null;
  stand.gezien = new Map();
  stand.bestanden = new Map();
  // De gedeelde repo's die dit toestel nu leest; wat er nog van een andere in
  // de kopie staat, valt weg.
  const ids = new Set(GEDEELD.map(repoId));
  const gedeeld = (gelezen.gedeeld || []).filter((g) => ids.has(g.id));
  stand.onleesbaar = gedeeld.filter((g) => g.fout);
  const gedeeldeBronnen = gedeeld.filter((g) => !g.fout)
    .flatMap((g) => [[padIn(g.id, "taken.md"), g.taken || ""], [padIn(g.id, "agenda.md"), g.agenda || ""]]);
  const eigen = typeof taken === "string" ? [["taken.md", taken], ["agenda.md", agenda]] : [];
  stand.bronnen = new Map([...eigen, ...gedeeldeBronnen,
    ...notities.filter(([, t]) => t).map(([naam, t]) => [`mensen/${naam}.md`, t])]);
  stand.items = [...[...eigen, ...gedeeldeBronnen].flatMap(([pad, md]) => leesBestand(pad, md)), ...beloftes.flat(),
    ...(werklijst ? werklijstItems(werklijst, mensen) : [])];
  stand.geladen = true;
  if (!stand.maand) {
    const nu = vandaag();
    stand.maand = new Date(nu.getFullYear(), nu.getMonth(), 1);
    stand.gekozenDag = iso(nu);
  }
  stand.echt = new Map(stand.bronnen);
  toonMetWachtrij(leesWachtrij().filter((o) => !o.fout).map((o) => o.pad));
}

// --- afvinken en notities ------------------------------------------------------------

let ongedaan = null; // { pad, eersteRegel, regelnummer, onderwerp } van de laatste afvinking

const AFVINK_BERICHT = {
  vraag: "Vraag beantwoord via de app",
  taak: "Taak afgevinkt via de app",
  belofte: "Belofte afgevinkt via de app",
  afspraak: "Afspraak afgevinkt via de app",
};

async function afvinken(index) {
  const item = stand.items[index];
  const sleutel = leesSleutel();
  if (!item || item.af || !sleutel || !AFVINK_BERICHT[item.bron]) return;
  // Een belofte of afspraak heeft geen [cat:: ]: het ✅ komt vlak voor [due:: ].
  const zonderCategorie = item.bron !== "taak";
  el("afvinken").disabled = true;
  meld("Bezig met afvinken…");
  if (item.bron === "taak" && item.elke && HERHALINGEN.includes(item.elke)) {
    try {
      const deel = ({ eersteRegel, regelnummer, elke, termijn, tekst, categorie, wacht }) =>
        ({ eersteRegel, regelnummer, elke, termijn, tekst, categorie, wacht });
      const bericht = "Herhalende taak afgevinkt via de app";
      const resultaat = await wijzigOfWacht(item, "herhalen", { item: deel(item), datum: iso(vandaag()) }, bericht,
        `"${item.onderwerp}" afvinken`);
      if (!resultaat) { afvinkenWacht(item); return; }
      sluitDetail();
      toon();
      meldMetTerug(`Afgevinkt: ${item.onderwerp}. Ze komt terug op ${datumInZin(resultaat.volgende)}.`);
    } catch (fout) {
      el("afvinken").disabled = false;
      meld(fout.message, true);
    }
    return;
  }
  try {
    const bericht = AFVINK_BERICHT[item.bron];
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, datum: iso(vandaag()), zonderCategorie };
    const resultaat = await wijzigOfWacht(item, "afvinken", args, bericht, `"${item.onderwerp}" afvinken`);
    if (!resultaat) { afvinkenWacht(item); return; }
    ongedaan = { pad: item.pad, eersteRegel: resultaat.eersteRegel, regelnummer: resultaat.regelnummer, onderwerp: item.onderwerp };
    sluitDetail();
    toon();
    el("melding").classList.remove("fout");
    el("melding").innerHTML = `Afgevinkt: ${ontsnap(item.onderwerp)}. ` +
      `<button type="button" class="knop-link" id="ongedaan">Ongedaan maken</button>`;
  } catch (fout) {
    el("afvinken").disabled = false;
    meld(fout.message, true);
  }
}

// Het afvinken wacht op het toestel, met de datum van vandaag. Ongedaan maken
// kan dan door het in de wachtrij weg te gooien.
function afvinkenWacht(item) {
  sluitDetail();
  el("afvinken").disabled = false;
  const hoe = wachtReden === "volgorde"
    ? "staat achter wat nog wacht voor dit bestand en wordt meteen mee weggeschreven"
    : "wordt weggeschreven zodra er bereik is";
  meld(`${wachtReden === "volgorde" ? "" : "Geen bereik: "}"${item.onderwerp}" is afgevinkt op dit toestel en ${hoe}. ` +
    "Wil je het terugdraaien, gooi het dan weg in de balk bovenaan.");
}

async function draaiTerug() {
  const vorige = ongedaan;
  const sleutel = leesSleutel();
  if (!vorige || !sleutel) return;
  ongedaan = null;
  meld("Bezig met terugzetten…");
  try {
    const nieuw = await wijzigBestand(vorige.pad, sleutel, "Afvinken via de app ongedaan gemaakt", (tekst) =>
      maakOngedaan(tekst, vorige.eersteRegel, vorige.regelnummer).tekst);
    vervangNa(vorige.pad, nieuw);
    toon();
    meld(`Teruggezet: ${vorige.onderwerp}.`);
  } catch (fout) {
    meld(fout.message, true);
  }
}

// --- werken zonder bereik ----------------------------------------------------------------------
//
// Een nieuwe taak, belofte of afspraak, een notitie en een verplaatsing kunnen
// ook zonder bereik. De app bewaart dan wat er moet gebeuren op dit toestel,
// niet het bestand: zodra er weer bereik is, voert ze het uit op een vers
// gelezen versie, zoals altijd. Het tijdstip is dat van toen je het intikte.
// Lukt er een niet, dan blijft ze staan met de reden.

const WACHTRIJ_OPSLAG = "overzicht.wachtrij";

const WACHT_BEWERKINGEN = {
  taak: (inhoud, a) => voegTaakToe(inhoud, a.tekst, a.categorie, a.termijn, a.datum, a.wacht, a.elke || "").tekst,
  belofte: (inhoud, a) => voegBelofteToe(inhoud, a.regels),
  afspraak: (inhoud, a) => voegAfspraakToe(inhoud, a.regels),
  vraag: (inhoud, a) => voegVraagToe(inhoud, a.regels),
  notitie: (inhoud, a) => voegNotitieToe(inhoud, a.eersteRegel, a.regelnummer, a.moment, a.tekst).tekst,
  gedachte: (inhoud, a) => voegGedachteToe(inhoud, a.moment, a.tekst),
  // verplaats, afvinken, herhalen en de rest: uit BEWERKINGEN hieronder.
};

// Bestanden die in de lijsten staan (taken, agenda, mensen/). De inbox en de
// gedachten niet: die zijn er alleen om in te schrijven.
function inLijsten(pad) {
  const binnen = deelPad(pad).pad;
  return binnen === "taken.md" || binnen === "agenda.md" || /^mensen\/[^/]+\.md$/.test(pad);
}

// Wijzigingen aan een bestaand blok, met bereik en zonder: elk geeft
// { tekst, regelnummer? }. Alles wat ze nodig hebben, zit in de args, ook het
// moment, zodat het later wegschrijven hetzelfde schrijft als nu.
const BEWERKINGEN = {
  bewerk: (inhoud, a) => bewerkTaak(inhoud, a.eersteRegel, a.regelnummer, a.tekst, a.categorie, a.moment, a.notitie, a.door, a.elke),
  verwijder: (inhoud, a) => ({ tekst: verwijderVinkje(inhoud, a.eersteRegel, a.regelnummer, a.moment, a.opmerking, VERWIJDER_KOP[a.bron]) }),
  notitieWeg: (inhoud, a) => verwijderNotitie(inhoud, a.eersteRegel, a.regelnummer, a.notitie, a.opmerking, a.moment, a.herken),
  notitieBewerk: (inhoud, a) => bewerkNotitie(inhoud, a.eersteRegel, a.regelnummer, a.notitie, a.tekst, a.moment, a.herken),
  verplaats: (inhoud, a) => verplaats(inhoud, a.eersteRegel, a.regelnummer, a.datum, a.moment, a.notitie),
  afvinken: (inhoud, a) => vinkAf(inhoud, a.eersteRegel, a.regelnummer, a.datum, a.zonderCategorie ? [/\[due::/] : undefined),
  herhalen: (inhoud, a) => vinkAfEnHerhaal(inhoud, a.item, a.datum),
  wachtOp: (inhoud, a) => zetWacht(inhoud, a.eersteRegel, a.regelnummer, a.naam),
  koppel: (inhoud, a) => koppelInBlok(inhoud, a.eersteRegel, a.regelnummer, a.naam, a.bestand),
  beantwoord: (inhoud, a) => beantwoordVraag(inhoud, a.eersteRegel, a.regelnummer, a.moment, a.antwoord, a.datum),
};
for (const [soort, doe] of Object.entries(BEWERKINGEN)) WACHT_BEWERKINGEN[soort] = (inhoud, a) => doe(inhoud, a).tekst;

function herkenNotitie(n) {
  return n ? { moment: n.moment, eerste: n.tekst.split("\n")[0] } : null;
}

// Met bereik: schrijven, met "Ongedaan maken". Zonder bereik: in de wachtrij,
// en meteen zo in de lijsten. Wacht er al iets voor hetzelfde bestand, dan
// komt het erachter in de rij, ook met bereik: anders zou het voorsteken, op
// een bestand waarin de wijziging van ervoor nog niet staat. Geeft wat de
// bewerking gaf (met het nieuwe regelnummer), of null als het wacht.
async function wijzigOfWacht(item, soort, args, bericht, beschrijving) {
  if (wachtVoor(item.pad)) {
    zetInWachtrij({ soort, pad: item.pad, bericht, args, beschrijving }, null, "volgorde");
    verwerkWachtrij();
    return null;
  }
  let resultaat;
  try {
    const nieuw = await wijzigMetTerug(item.pad, leesSleutel(), bericht, (inhoud) => {
      resultaat = BEWERKINGEN[soort](inhoud, args);
      return resultaat.tekst;
    });
    vervangNa(item.pad, nieuw);
    return resultaat;
  } catch (fout) {
    if (!fout.netwerk) throw fout;
    zetInWachtrij({ soort, pad: item.pad, bericht, args, beschrijving }, fout);
    return null;
  }
}

// Na een wijziging die wacht: het detailpaneel opnieuw, zoals het nu getoond wordt.
function heropenNaWacht(item, wat) {
  const index = zoekItem(item.pad, item.regelnummer);
  if (index !== -1) openDetail(index); else sluitDetail();
  meldWacht(wat);
}

function leesWachtrij() {
  try { return JSON.parse(localStorage.getItem(WACHTRIJ_OPSLAG) || "[]"); } catch { return []; }
}

function bewaarWachtrij(rij) {
  try { localStorage.setItem(WACHTRIJ_OPSLAG, JSON.stringify(rij)); return true; } catch { return false; }
}

// --- een melding in de inbox -----------------------------------------------------------------
//
// Wat nieuw binnenkomt via de app (taak, afspraak, belofte, vraag) krijgt ook
// een regel in inbox/nieuw-uit-de-app.md. Claude kijkt die regels een of twee
// keer per dag na met de skill `app-nakijken` in de kluis: namen koppelen,
// twijfels noteren, en de regel weghalen. De melding is een bijzaak: lukt ze
// niet, dan is wat je toevoegde toch bewaard.

const MELDINGEN = "inbox/nieuw-uit-de-app.md";
const MELDINGEN_KOP = `# Nieuw uit de app

Wat via de app binnenkwam en nog nagekeken moet worden. Eén regel per nieuwe
taak, afspraak, belofte of vraag: wanneer, wat, in welk bestand, en de tekst
zoals ze weggeschreven werd. De skill \`app-nakijken\` koppelt de namen aan
\`mensen/\`, noteert wat twijfel geeft, en haalt de regel dan weg.

## Na te kijken
`;

function voegMeldingToe(markdown, regel) {
  const tekst = markdown.trim() ? markdown : MELDINGEN_KOP;
  const regels = tekst.replace(/\s*$/, "").split("\n");
  const kop = regels.findIndex((r) => /^## Na te kijken\s*$/.test(r));
  if (kop === -1) return `${regels.join("\n")}\n\n## Na te kijken\n\n${regel}\n`;
  let einde = regels.findIndex((r, i) => i > kop && /^#{1,2} /.test(r));
  if (einde === -1) einde = regels.length;
  while (einde > kop + 1 && regels[einde - 1].trim() === "") einde--;
  regels.splice(einde, 0, ...(einde === kop + 1 ? [""] : []), regel);
  return `${regels.join("\n")}\n`;
}

function meldingRegel(moment, soort, pad, tekst) {
  const kort = kaal(tekst.replace(/\s+/g, " ").trim());
  return `- ${moment} · ${soort} · ${pad} · ${kort.length > 140 ? `${kort.slice(0, 137)}…` : kort}`;
}

function voerUit(sleutel, opdracht) {
  const onzeker = opdracht.onzeker || null;
  if (opdracht.soort === "melding") {
    return wijzigBestand(opdracht.pad, sleutel, opdracht.bericht, (inhoud) => voegMeldingToe(inhoud, opdracht.args.regel),
      { alsNieuw: "", onzeker });
  }
  // De gedachten beginnen hun bestand als het er nog niet is, de rest niet.
  const alsNieuw = opdracht.soort === "gedachte" ? GEDACHTEN_KOP : null;
  return wijzigBestand(opdracht.pad, sleutel, opdracht.bericht,
    (inhoud) => WACHT_BEWERKINGEN[opdracht.soort](inhoud, opdracht.args), { onzeker, alsNieuw });
}

function meldingOpdracht(opdracht) {
  return { soort: "melding", pad: MELDINGEN, bericht: "Melding in de inbox via de app",
    args: { regel: meldingRegel(opdracht.moment, opdracht.melding, opdracht.pad, opdracht.meldTekst) },
    beschrijving: `melding in de inbox over ${opdracht.beschrijving}` };
}

// --- twijfels van app-nakijken -----------------------------------------------------------------
//
// Wat de skill app-nakijken niet zeker wist, staat onder "## Twijfels" in
// inbox/nieuw-uit-de-app.md, één regel per geval in een vaste vorm:
// "- datum · soort · bestand · tekst · naam · kandidaten". De app toont ze op
// Vandaag met een knop om ze op te lossen; daarna haalt ze de regel weg.

function leesTwijfels(markdown) {
  const regels = markdown.split(/\r?\n/);
  const kop = regels.findIndex((r) => /^## Twijfels\s*$/.test(r));
  if (kop === -1) return [];
  const uit = [];
  for (let i = kop + 1; i < regels.length && !/^#{1,2} /.test(regels[i]); i++) {
    if (!/^- /.test(regels[i])) continue;
    const delen = regels[i].slice(2).split(" · ").map((d) => d.trim());
    const vast = delen.length >= 5 && ["dubbel", "spelling", "geen notitie", "velden"].includes(delen[1]);
    uit.push(vast ? {
      regel: regels[i], datum: delen[0], soort: delen[1], pad: delen[2], tekst: delen[3], naam: delen[4],
      kandidaten: (delen[5] || "").split(",").map((k) => k.trim()).filter(Boolean),
    } : { regel: regels[i], soort: "anders", tekst: regels[i].slice(2) });
  }
  return uit;
}

// Haalt een of meer twijfels weg; de eerste moet er nog staan.
function haalTwijfelWeg(markdown, ...weg) {
  const regels = markdown.split("\n");
  if (!regels.includes(weg[0])) throw new Error("Die twijfel staat er niet meer. Vernieuw eerst.");
  return regels.filter((r) => !weg.includes(r)).join("\n");
}

// Twijfels over dezelfde naam in hetzelfde item zijn samen opgelost.
function verwanteTwijfels(t) {
  return [t.regel, ...(stand.twijfels || [])
    .filter((x) => x.regel !== t.regel && x.pad && x.pad === t.pad && x.tekst === t.tekst && x.naam === t.naam)
    .map((x) => x.regel)];
}

// Het open item waar een twijfel over gaat: in dat bestand, met een tekst die
// zo begint.
function itemVanTwijfel(t) {
  if (!t.pad || !t.tekst) return -1;
  const begin = plat(t.tekst.replace(/…$/, "").replace(/\s+/g, " ").trim());
  return stand.items.findIndex((i) => !i.af && i.pad === t.pad &&
    plat(kaal(i.tekst).replace(/\s+/g, " ")).startsWith(begin));
}

async function losTwijfelOp(index, actie, bestand) {
  const t = (stand.twijfels || [])[index];
  const sleutel = leesSleutel();
  if (!t || !sleutel) return;
  try {
    if (actie === "koppel") {
      const item = itemVanTwijfel(t);
      if (item === -1) throw new Error("De taak of afspraak waar de twijfel over gaat, staat er niet meer zo.");
      await bewaarKoppeling(item, t.naam, bestand);
      sluitDetail();
    } else if (actie === "persoon") {
      openPersoon(t.naam, itemVanTwijfel(t));
      stand.twijfelNaPersoon = verwanteTwijfels(t);
      return;
    } else if (actie === "open") {
      const item = itemVanTwijfel(t);
      if (item === -1) throw new Error("De taak waar de twijfel over gaat, staat er niet meer zo.");
      openDetail(item);
      return;
    }
    await haalTwijfelRegelWeg(sleutel, ...(actie === "koppel" ? verwanteTwijfels(t) : [t.regel]));
  } catch (fout) {
    meld(fout.message, true);
  }
}

async function haalTwijfelRegelWeg(sleutel, ...regels) {
  const nieuw = await wijzigBestand(MELDINGEN, sleutel, "Twijfel opgelost via de app", (inhoud) => haalTwijfelWeg(inhoud, ...regels));
  stand.twijfels = leesTwijfels(nieuw);
  toon();
}

function twijfelKnoppen(t, index) {
  const naam = (b) => { const p = stand.personen.get(b); return p ? p.titel : b; };
  const knop = (actie, tekst, bestand = "") =>
    `<button type="button" class="knop knop-tweede" data-twijfel="${index}" data-actie="${actie}" data-bestand="${ontsnap(bestand)}">${ontsnap(tekst)}</button>`;
  const knoppen = [];
  if (t.soort === "dubbel" || t.soort === "spelling") {
    for (const b of t.kandidaten.filter((k) => stand.personen.has(k))) knoppen.push(knop("koppel", `${t.naam} is ${naam(b)}`, b));
  }
  if (t.soort === "geen notitie" || t.soort === "spelling") knoppen.push(knop("persoon", `Notitie voor ${t.naam}`));
  if (t.soort === "velden") knoppen.push(knop("open", "Taak openen"));
  knoppen.push(`<button type="button" class="knop-link" data-twijfel="${index}" data-actie="laat">Laat zo</button>`);
  return knoppen.join("");
}

function twijfelZin(t) {
  if (t.soort === "dubbel") return `"${t.naam}" kan meer dan één persoon zijn.`;
  if (t.soort === "spelling") return `"${t.naam}": anders geschreven dan in mensen/?`;
  if (t.soort === "geen notitie") return `"${t.naam}" heeft geen notitie in mensen/.`;
  if (t.soort === "velden") return `Er ontbreekt iets: ${t.naam}.`;
  return t.tekst;
}

// Na een notitie voor iemand nieuw: de twijfel waar ze vandaan kwam, weg.
async function naPersoonVanTwijfel() {
  const regels = stand.twijfelNaPersoon;
  stand.twijfelNaPersoon = null;
  if (regels && regels.length) await haalTwijfelRegelWeg(leesSleutel(), ...regels).catch((fout) => meld(fout.message, true));
}

// Na een nieuwe taak, afspraak, belofte of vraag: de melding. Zonder bereik
// gaat ze in de wachtrij; een andere fout slaat ze over.
async function meldInInbox(sleutel, opdracht) {
  if (!opdracht.melding) return;
  try {
    await schrijfOfWacht(sleutel, meldingOpdracht(opdracht));
  } catch { /* de melding is een bijzaak */ }
}

// Probeert te schrijven; zonder bereik gaat het in de wachtrij. Geeft de nieuwe
// tekst van het bestand, of null als het in de wachtrij staat.
async function schrijfOfWacht(sleutel, opdracht) {
  if (wachtVoor(opdracht.pad)) {
    zetInWachtrij(opdracht, null, "volgorde");
    verwerkWachtrij();
    return null;
  }
  try {
    const nieuw = await voerUit(sleutel, opdracht);
    await meldInInbox(sleutel, opdracht);
    return nieuw;
  } catch (fout) {
    if (!fout.netwerk) throw fout;
    zetInWachtrij(opdracht, fout);
    return null;
  }
}

// Wacht er nog iets (dat niet mislukte) voor dit bestand?
function wachtVoor(pad) {
  return leesWachtrij().some((o) => !o.fout && o.pad === pad);
}

// Waarom het laatste in de wachtrij ging: "bereik", of "volgorde" als er al
// iets wachtte voor hetzelfde bestand. meldWacht zegt het zo.
let wachtReden = "bereik";

// Zet een opdracht in de wachtrij en toont ze meteen in de lijsten. Viel de
// verbinding weg tijdens het schrijven, dan gaat `onzeker` mee.
function zetInWachtrij(opdracht, fout = null, reden = "bereik") {
  wachtReden = reden;
  const rij = leesWachtrij();
  rij.push({ ...opdracht, ...(fout && fout.onzeker ? { onzeker: fout.onzeker } : {}), id: `${Date.now()}-${rij.length}` });
  if (!bewaarWachtrij(rij)) throw new Error("Geen bereik, en deze browser laat niet toe dat het op het toestel bewaard wordt.");
  if (inLijsten(opdracht.pad)) {
    toonMetWachtrij([opdracht.pad]);
    if (stand.geladen) toon();
  }
  toonWachtrij();
}

let wachtrijBezig = false;

// Schrijft weg wat wacht, in de volgorde waarin het ingetikt werd. Stopt bij
// een netwerkfout; een andere fout blijft bij de opdracht staan.
async function verwerkWachtrij() {
  const sleutel = leesSleutel();
  if (wachtrijBezig || !sleutel) return;
  if (!leesWachtrij().some((o) => !o.fout)) { toonWachtrij(); return; }
  wachtrijBezig = true;
  let gelukt = 0;
  let geweigerd = false;
  const gedaan = new Set();
  try {
    // Opnieuw kijken na elke ronde: wat er intussen achteraan bijkwam, mag mee.
    for (let ronde = leesWachtrij().filter((o) => !o.fout); ronde.length;
      ronde = leesWachtrij().filter((o) => !o.fout && !gedaan.has(o.id))) {
      let gestopt = false;
      for (const opdracht of ronde) {
        gedaan.add(opdracht.id);
        try {
          const nieuw = await voerUit(sleutel, opdracht);
          bewaarWachtrij(leesWachtrij().filter((o) => o.id !== opdracht.id));
          if (stand.geladen && inLijsten(opdracht.pad)) vervangNa(opdracht.pad, nieuw);
          if (opdracht.soort !== "melding") gelukt++;
          await meldInInbox(sleutel, opdracht);
        } catch (fout) {
          if (fout.netwerk) {
            // Viel het weg tijdens het schrijven zelf: onthouden waarop, voor de volgende keer.
            if (fout.onzeker) bewaarWachtrij(leesWachtrij().map((o) => (o.id === opdracht.id ? { ...o, onzeker: fout.onzeker } : o)));
            gestopt = true;
            break;
          }
          bewaarWachtrij(leesWachtrij().map((o) => (o.id === opdracht.id ? { ...o, fout: fout.message } : o)));
          if (inLijsten(opdracht.pad)) { toonMetWachtrij([opdracht.pad]); geweigerd = true; }
        }
      }
      if (gestopt) break;
    }
  } finally {
    wachtrijBezig = false;
  }
  if ((gelukt || geweigerd) && stand.geladen) toon();
  if (gelukt && !el("gedachte").hidden) toonGedachten();
  if (gelukt) meld(gelukt === 1 ? "Wat zonder bereik wachtte, is weggeschreven." : `${gelukt} dingen die zonder bereik wachtten, zijn weggeschreven.`);
  toonWachtrij();
}

function toonWachtrij() {
  const rij = leesWachtrij();
  const wacht = rij.filter((o) => !o.fout);
  const mis = rij.filter((o) => o.fout);
  const vak = el("wachtrij");
  vak.hidden = !rij.length;
  vak.innerHTML = (wacht.length ? `<div>${wacht.length === 1 ? "Eén wijziging wacht" : `${wacht.length} wijzigingen wachten`} op bereik: ` +
      `${wacht.map((o) => ontsnap(o.beschrijving)).join("; ")}. <button type="button" class="knop-link" data-wachtrij-nu>Nu proberen</button></div>` : "") +
    mis.map((o) => `<div class="fout">Lukte niet: ${ontsnap(o.beschrijving)} (${ontsnap(o.fout)}) ` +
      `<button type="button" class="knop-link" data-wachtrij-weg="${ontsnap(o.id)}">Weggooien</button></div>`).join("");
}

function meldWacht(wat) {
  if (wachtReden === "volgorde") {
    meld(`${wat[0].toUpperCase()}${wat.slice(1)} komt in de rij achter wat nog wacht voor dit bestand, en wordt meteen mee weggeschreven.`);
  } else {
    meld(`Geen bereik: ${wat} staat op dit toestel en wordt weggeschreven zodra er bereik is.`);
  }
}

// --- ongedaan maken na verplaatsen, bewerken en verwijderen -------------------------------
//
// De app onthoudt het bestand van vóór de laatste zulke wijziging. "Ongedaan
// maken" zet die versie terug, maar alleen als het bestand intussen niet
// veranderde: anders zou het werk van daarna verloren gaan.

let terug = null; // { pad, voor, na, bericht }

async function wijzigMetTerug(pad, sleutel, bericht, wijzig) {
  let voor;
  const na = await wijzigBestand(pad, sleutel, bericht, (inhoud) => {
    voor = inhoud;
    return wijzig(inhoud);
  });
  terug = { pad, voor, na, bericht };
  return na;
}

// Ook in het detailpaneel en het venster Gedachte: die liggen over de melding
// bovenaan, en op de gsm kun je die dan niet aantikken.
function meldMetTerug(tekst) {
  const html = `${ontsnap(tekst)} <button type="button" class="knop-link terugzetten">Ongedaan maken</button>`;
  el("melding").classList.remove("fout");
  el("melding").innerHTML = html;
  el("detail-melding").innerHTML = el("detail").hidden ? "" : html;
  el("gedachte-melding").innerHTML = el("gedachte").hidden ? "" : html;
  if (!el("detail").hidden) el("detail").scrollTop = 0;
  if (!el("gedachte").hidden) el("gedachte-melding").scrollIntoView({ block: "nearest" });
}

function wisBinnenMeldingen() {
  el("detail-melding").innerHTML = "";
  el("gedachte-melding").innerHTML = "";
}

// Zet het terug zoals het was. Geeft de fout als het bestand intussen veranderde.
function zetTerug(inhoud, vorige) {
  if (inhoud !== vorige.na) {
    throw new Error(`${vorige.pad} veranderde intussen. Er is niets teruggezet; doe het in Obsidian.`);
  }
  return vorige.voor;
}

async function draaiWijzigingTerug() {
  const vorige = terug;
  const sleutel = leesSleutel();
  if (!vorige || !sleutel) return;
  terug = null;
  wisBinnenMeldingen();
  meld("Bezig met terugzetten…");
  try {
    await wijzigBestand(vorige.pad, sleutel, `Ongedaan gemaakt via de app: ${vorige.bericht}`,
      (inhoud) => zetTerug(inhoud, vorige));
    if (vorige.pad === GEDACHTEN) {
      if (!el("gedachte").hidden) await toonGedachten();
    } else {
      vervangNa(vorige.pad, vorige.voor);
      sluitDetail();
      toon();
    }
    meld("Teruggezet zoals het was.");
  } catch (fout) {
    meld(fout.message, true);
  }
}

function nu() {
  const d = new Date();
  return `${iso(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const NOTITIE_BERICHT = {
  vraag: "Notitie bij een vraag via de app",
  taak: "Notitie bij een taak via de app",
  belofte: "Notitie bij een belofte via de app",
  afspraak: "Notitie bij een afspraak via de app",
};

async function bewaarNotitie(index) {
  const item = stand.items[index];
  const sleutel = leesSleutel();
  const tekst = el("notitieveld").value;
  if (!item || item.af || !sleutel || !tekst.trim() || !NOTITIE_BERICHT[item.bron]) return;
  el("notitieknop").disabled = true;
  meld("Bezig met bewaren…");
  try {
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, moment: nu(), tekst };
    const nieuw = await schrijfOfWacht(sleutel, { soort: "notitie", pad: item.pad, bericht: NOTITIE_BERICHT[item.bron],
      args, beschrijving: `notitie bij "${item.onderwerp}": "${tekst.replace(/\s+/g, " ").trim()}"` });
    el("notitieveld").value = "";
    if (nieuw === null) {
      const index = stand.items.findIndex((i) => i.pad === item.pad && i.eersteRegel === item.eersteRegel);
      if (index !== -1) openDetail(index);
      meldWacht("de notitie");
      return;
    }
    vervangNa(item.pad, nieuw);
    toon();
    // Een notitie verandert de eerste regel niet: daarop terugvinden.
    openDetail(stand.items.findIndex((i) => i.pad === item.pad && i.eersteRegel === item.eersteRegel));
    meld("Notitie bewaard.");
  } catch (fout) {
    meld(fout.message, true);
  } finally {
    el("notitieknop").disabled = false;
  }
}

// --- verplaatsen ---------------------------------------------------------------------------

// Snelkeuzes boven het datumveld, gerekend vanaf vandaag. Ze vullen alleen de
// datum in; de opmerking blijft verplicht.
function verplaatsKeuzes() {
  const maandag = plusDagen(((8 - vandaag().getDay()) % 7) || 7);
  return [["Morgen", plusDagen(1)], ["Maandag", maandag], ["Over een week", plusDagen(7)],
    ["Over twee weken", plusDagen(14)]];
}

function toonVerplaatsKeuzes() {
  el("verplaats-snel").innerHTML = verplaatsKeuzes().map(([naam, datum]) =>
    `<button type="button" class="chip" data-verplaats-naar="${datum}">${naam} <span class="zacht">${korteDatum(datum)}</span></button>`).join("");
}

const VERPLAATS_BERICHT = {
  taak: "Taak verplaatst via de app",
  belofte: "Belofte verplaatst via de app",
  afspraak: "Afspraak verplaatst via de app",
};

async function bewaarVerplaatsing(index) {
  const item = stand.items[index];
  const sleutel = leesSleutel();
  const datum = el("verplaats-datum").value;
  const opmerking = el("verplaats-reden").value;
  if (!item || item.af || !sleutel || !VERPLAATS_BERICHT[item.bron]) return;
  if (!datum || !opmerking.trim()) return;
  if (datum === item.termijn) { meld("Dat is dezelfde datum. Er is niets weggeschreven.", true); return; }
  el("verplaatsknop").disabled = true;
  meld("Bezig met verplaatsen…");
  try {
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, datum, moment: nu(),
      notitie: verplaatsZin(item.termijn, datum, opmerking) };
    const resultaat = await wijzigOfWacht(item, "verplaats", args, VERPLAATS_BERICHT[item.bron],
      `"${item.onderwerp}" naar ${korteDatum(datum)}`);
    el("verplaats-reden").value = "";
    if (!resultaat) { heropenNaWacht(item, "de verplaatsing"); return; }
    toon();
    openDetail(zoekItem(item.pad, resultaat.regelnummer));
    meldMetTerug(`Verplaatst naar ${datumInZin(datum)}: ${item.onderwerp}.`);
  } catch (fout) {
    meld(fout.message, true);
  } finally {
    el("verplaatsknop").disabled = false;
  }
}

// --- een taak, belofte of afspraak bewerken ------------------------------------------------

const BEWERK_BERICHT = {
  vraag: ["Vraag bewerkt via de app", "Vraag bewerkt."],
  taak: ["Taak bewerkt via de app", "Taak bewerkt."],
  belofte: ["Belofte bewerkt via de app", "Belofte bewerkt."],
  afspraak: ["Afspraak bewerkt via de app", "Afspraak bewerkt."],
};

async function bewaarBewerking(index) {
  const item = stand.items[index];
  const sleutel = leesSleutel();
  const tekst = el("bewerk-tekst").value;
  const opmerking = el("bewerk-reden").value;
  const belofte = item && item.bron === "belofte";
  if (!item || !BEWERK_BERICHT[item.bron] || item.af || !sleutel || !tekst.trim() || !opmerking.trim()) return;
  const tekstAnders = tekst.replace(/\s+/g, " ").trim() !== item.tekst.replace(/\s+/g, " ").trim();
  const categorie = item.bron === "taak" ? el("bewerk-categorie").value : "";
  const catAnders = Boolean(categorie) && categorie !== item.categorie;
  // Bij een belofte: wie het beloofde. [door:: ] krijgt de voornaam van de persoon.
  const p = belofte ? stand.personen.get(item.bij) : null;
  const doorNu = belofte && el("bewerk-wie").value === "ander" ? schoneNaam(p ? p.voornaam : item.door || "") : "";
  const doorAnders = belofte && Boolean(doorNu) !== Boolean(item.door);
  const elkeNu = item.bron === "taak" ? el("bewerk-elke").value : "";
  const elkeAnders = item.bron === "taak" && elkeNu !== (item.elke || "");
  if (!tekstAnders && !catAnders && !doorAnders && !elkeAnders) { meld("Er is niets veranderd. Er is niets weggeschreven.", true); return; }
  const [eerste, ...verder] = opmerking.split(/\r?\n/).filter((r) => r.trim() !== "");
  const notitie = [`Bewerkt: ${eerste}`, ...verder,
    ...(tekstAnders ? [`Was: ${item.tekst}`] : []),
    ...(catAnders ? [`Categorie was: ${item.categorie || "geen"}`] : []),
    ...(doorAnders ? [`Beloofd door was: ${item.door || "mij"}`] : []),
    ...(elkeAnders ? [`Herhaling was: ${item.elke ? `elke ${item.elke}` : "geen"}`] : [])].join("\n");
  el("bewerkknop").disabled = true;
  meld("Bezig met bewaren…");
  try {
    const [bericht, klaar] = BEWERK_BERICHT[item.bron];
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, tekst: tekstAnders ? tekst : null,
      categorie: catAnders ? categorie : "", moment: nu(), notitie, door: doorAnders ? doorNu : undefined,
      elke: elkeAnders ? elkeNu : undefined };
    const resultaat = await wijzigOfWacht(item, "bewerk", args, bericht, `"${item.onderwerp}" bewerken`);
    if (!resultaat) { heropenNaWacht(item, "de bewerking"); return; }
    toon();
    openDetail(zoekItem(item.pad, resultaat.regelnummer));
    meldMetTerug(klaar);
  } catch (fout) {
    meld(fout.message, true);
  } finally {
    el("bewerkknop").disabled = false;
  }
}

// --- een taak, afspraak of belofte verwijderen ------------------------------------------

const SOORT_NAAM = { taak: "taak", afspraak: "afspraak", belofte: "belofte", vraag: "vraag" };

async function bewaarVerwijdering(index) {
  const item = stand.items[index];
  const sleutel = leesSleutel();
  const opmerking = el("verwijder-reden").value;
  if (!item || !VERWIJDER_KOP[item.bron] || item.af || !sleutel || !opmerking.trim()) return;
  el("verwijderknop").disabled = true;
  meld("Bezig met verwijderen…");
  try {
    const naam = SOORT_NAAM[item.bron];
    const bericht = `${naam[0].toUpperCase()}${naam.slice(1)} verwijderd via de app`;
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, moment: nu(), opmerking, bron: item.bron };
    const resultaat = await wijzigOfWacht(item, "verwijder", args, bericht, `"${item.onderwerp}" verwijderen`);
    sluitDetail();
    if (!resultaat) { el("verwijder-reden").value = ""; meldWacht("het verwijderen"); return; }
    toon();
    meldMetTerug(`Verwijderd: ${item.onderwerp}. Ze staat nog als commentaar in ${item.pad}.`);
  } catch (fout) {
    meld(fout.message, true);
  } finally {
    el("verwijderknop").disabled = false;
  }
}

// --- een notitie bewerken -----------------------------------------------------------------

const NOTITIE_BEWERKT_BERICHT = {
  vraag: "Notitie bij een vraag bewerkt via de app",
  taak: "Notitie bij een taak bewerkt via de app",
  belofte: "Notitie bij een belofte bewerkt via de app",
  afspraak: "Notitie bij een afspraak bewerkt via de app",
};

// Een vak onder de notitie: om ze te bewerken, of om te zeggen waarom ze weg mag.
function toonNotitieBewerken(k, weg = false) {
  const item = stand.items[Number(el("notitielijst").dataset.item)];
  const li = el("notitielijst").querySelector(`[data-notitie="${k}"]`);
  if (!item || !li || li.querySelector("form")) return;
  const { tekst } = notitieDelen(item.notities[k].tekst);
  const vak = document.createElement("form");
  vak.className = "notitieformulier notitie-bewerk";
  vak.dataset.notitie = String(k);
  if (weg) vak.dataset.weg = "ja";
  vak.innerHTML = weg
    ? `<textarea rows="2" required aria-label="Waarom de notitie weg mag" placeholder="Waarom (verplicht)"></textarea>
    <div class="knoppenrij"><button type="submit" class="knop knop-gevaar">Verwijderen</button>
    <button type="button" class="knop-link" data-notitie-annuleer>Annuleren</button></div>
    <p class="zacht klein">De notitie gaat weg, maar wat er stond komt met je opmerking in een commentaar onderaan het blok. Obsidian en de app tonen het niet.</p>`
    : `<textarea rows="3" required aria-label="Notitie bewerken"></textarea>
    <div class="knoppenrij"><button type="submit" class="knop">Bewaren</button>
    <button type="button" class="knop-link" data-notitie-annuleer>Annuleren</button></div>
    <p class="zacht klein">De datum van de notitie blijft. De oude tekst komt letterlijk op een regel eronder.</p>`;
  if (!weg) {
    vak.querySelector("textarea").value = tekst;
    li.querySelector(".notitie-tekst").hidden = true;
  }
  li.appendChild(vak);
  vak.querySelector("textarea").focus();
}

const NOTITIE_WEG_BERICHT = {
  vraag: "Notitie bij een vraag verwijderd via de app",
  taak: "Notitie bij een taak verwijderd via de app",
  belofte: "Notitie bij een belofte verwijderd via de app",
  afspraak: "Notitie bij een afspraak verwijderd via de app",
};

async function bewaarNotitieWeg(k, opmerking, knop) {
  const item = stand.items[Number(el("notitielijst").dataset.item)];
  const sleutel = leesSleutel();
  if (!item || !NOTITIE_WEG_BERICHT[item.bron] || item.af || !sleutel || !opmerking.trim()) return;
  knop.disabled = true;
  meld("Bezig met verwijderen…");
  try {
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, notitie: k, opmerking, moment: nu(),
      herken: herkenNotitie(item.notities[k]) };
    const resultaat = await wijzigOfWacht(item, "notitieWeg", args, NOTITIE_WEG_BERICHT[item.bron],
      `notitie bij "${item.onderwerp}" verwijderen`);
    if (!resultaat) { heropenNaWacht(item, "het verwijderen van de notitie"); return; }
    toon();
    openDetail(zoekItem(item.pad, resultaat.regelnummer));
    meldMetTerug("Notitie verwijderd. Ze staat nog als commentaar in het bestand.");
  } catch (fout) {
    knop.disabled = false;
    meld(fout.message, true);
  }
}

async function bewaarNotitieBewerking(k, nieuweTekst, knop) {
  const index = Number(el("notitielijst").dataset.item);
  const item = stand.items[index];
  const sleutel = leesSleutel();
  if (!item || !NOTITIE_BEWERKT_BERICHT[item.bron] || item.af || !sleutel || !nieuweTekst.trim()) return;
  knop.disabled = true;
  meld("Bezig met bewaren…");
  try {
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, notitie: k, tekst: nieuweTekst, moment: nu(),
      herken: herkenNotitie(item.notities[k]) };
    const resultaat = await wijzigOfWacht(item, "notitieBewerk", args, NOTITIE_BEWERKT_BERICHT[item.bron],
      `notitie bij "${item.onderwerp}" bewerken`);
    if (!resultaat) { heropenNaWacht(item, "de bewerkte notitie"); return; }
    toon();
    openDetail(zoekItem(item.pad, resultaat.regelnummer));
    meldMetTerug("Notitie bewerkt.");
  } catch (fout) {
    knop.disabled = false;
    meld(fout.message, true);
  }
}

// --- wachten op een ander -------------------------------------------------------------

async function bewaarWacht(index, naam) {
  const item = stand.items[index];
  const sleutel = leesSleutel();
  const nieuweNaam = schoneNaam(naam);
  if (!item || item.bron !== "taak" || item.af || !sleutel) return;
  if (nieuweNaam === (item.wacht || "")) return;
  el("wachtknop").disabled = el("wacht-weg").disabled = true;
  meld(nieuweNaam ? "Bezig met bewaren…" : "Bezig met weghalen…");
  try {
    const bericht = nieuweNaam ? "Taak wacht op een ander, via de app" : "Taak wacht niet meer, via de app";
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, naam: nieuweNaam };
    const resultaat = await wijzigOfWacht(item, "wachtOp", args, bericht,
      nieuweNaam ? `"${item.onderwerp}" wacht op ${nieuweNaam}` : `"${item.onderwerp}" wacht niet meer`);
    if (!resultaat) { heropenNaWacht(item, nieuweNaam ? `dat je op ${nieuweNaam} wacht` : "dat je niet meer wacht"); return; }
    toon();
    openDetail(zoekItem(item.pad, resultaat.regelnummer));
    meld(nieuweNaam ? `Je wacht op ${nieuweNaam}.` : "Je wacht hier niet meer op iemand.");
  } catch (fout) {
    meld(fout.message, true);
  } finally {
    el("wachtknop").disabled = el("wacht-weg").disabled = false;
  }
}

// Namen om uit te kiezen: de voornaam, of de volledige naam als die voornaam
// twee keer voorkomt.
function vulNamen() {
  const personen = [...stand.personen.values()];
  const namen = personen.map((p) =>
    personen.filter((q) => plat(q.voornaam) === plat(p.voornaam)).length === 1 ? p.voornaam : p.titel);
  el("namen").innerHTML = [...new Set(namen)].sort((a, b) => a.localeCompare(b))
    .map((n) => `<option value="${ontsnap(n)}"></option>`).join("");
  const opties = [...stand.personen].sort(([, a], [, b]) => a.titel.localeCompare(b.titel))
    .map(([bestand, p]) => `<option value="${ontsnap(bestand)}">${ontsnap(p.titel)}</option>`).join("");
  el("belofte-persoon").innerHTML = `<option value="" disabled selected>Kies…</option>${opties}`;
  el("afspraak-persoon").innerHTML = `<option value="">Niemand uit mensen/</option>${opties}`;
}

// --- een nieuwe belofte ---------------------------------------------------------------

function toonWieBelooft() {
  const p = stand.personen.get(el("belofte-persoon").value);
  el("belofte-ander").textContent = p ? `${p.voornaam} beloofde het` : "De ander beloofde het";
}

function openBelofte(bestand = "", vooraf = null) {
  sluitDetail();
  sluitNieuw();
  el("belofte-formulier").reset();
  el("belofte-persoon").value = stand.personen.has(bestand) ? bestand : "";
  if (vooraf) {
    el("belofte-tekst").value = vooraf.tekst || "";
    el("belofte-wie").value = vooraf.vanAnder ? "ander" : "ik";
    el("belofte-termijn").value = vooraf.termijn || "";
  }
  toonWieBelooft();
  el("belofte-termijn").min = iso(vandaag());
  el("belofte").hidden = false;
  el("sluier").hidden = false;
  el(!bestand ? "belofte-persoon" : "belofte-tekst").focus();
}

function sluitBelofte() {
  el("belofte").hidden = true;
  verbergSluier();
}

// Schrijft een nieuwe belofte weg. Geeft true als het lukte.
async function schrijfBelofte({ bestand, tekst, vanAnder, termijn }) {
  const sleutel = leesSleutel();
  const p = stand.personen.get(bestand);
  if (!sleutel || !p || !tekst.trim() || (termijn && !/^\d{4}-\d{2}-\d{2}$/.test(termijn))) return false;
  const regels = vinkjeRegels(tekst, iso(vandaag()),
    [vanAnder && `[door:: ${schoneNaam(p.voornaam)}]`, termijn && `[due:: ${termijn}]`]);
  meld("Bezig met bewaren…");
  try {
    const nieuw = await schrijfOfWacht(sleutel, { soort: "belofte", pad: `mensen/${bestand}.md`,
      bericht: "Belofte toegevoegd via de app", args: { regels }, beschrijving: `belofte bij ${p.voornaam}`,
      melding: vanAnder ? `belofte van ${p.voornaam}` : `belofte aan ${p.voornaam}`, moment: nu(), meldTekst: tekst });
    if (nieuw === null) { meldWacht("de belofte"); return true; }
    vervangBeloftes(bestand, nieuw);
    toon();
    meld(`Belofte bij ${p.titel} bewaard${vanAnder ? `, door ${p.voornaam}` : ", van jou"}.`);
    return true;
  } catch (fout) {
    meld(fout.message, true);
    return false;
  }
}

async function bewaarBelofte() {
  el("belofte-knop").disabled = true;
  const gelukt = await schrijfBelofte({
    bestand: el("belofte-persoon").value,
    tekst: el("belofte-tekst").value,
    vanAnder: el("belofte-wie").value === "ander",
    termijn: el("belofte-termijn").value,
  });
  el("belofte-knop").disabled = false;
  if (gelukt) sluitBelofte();
}

// De tekst van een item zoals ze in het bestand staat, zonder velden: om er
// namen in te zoeken. De herkomst hoort erbij, want ook daar staan namen.
function kaalBlok(i) {
  return `${i.tekst} ${i.herkomst || ""}`;
}

async function bewaarKoppeling(index, naam, bestand) {
  const item = stand.items[index];
  const sleutel = leesSleutel();
  if (!item || item.af || !sleutel) return;
  meld("Bezig met koppelen…");
  try {
    const soort = item.bron === "taak" ? "Taak" : "Afspraak";
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, naam, bestand };
    const resultaat = await wijzigOfWacht(item, "koppel", args, `${soort} gekoppeld aan ${naam} via de app`,
      `"${item.onderwerp}" koppelen aan ${naam}`);
    if (!resultaat) { heropenNaWacht(item, `de koppeling aan ${naam}`); return; }
    toon();
    openDetail(zoekItem(item.pad, resultaat.regelnummer));
    meldMetTerug(`Gekoppeld aan ${naam}.`);
  } catch (fout) {
    meld(fout.message, true);
  }
}

// --- een notitie voor iemand nieuw ---------------------------------------------------------
//
// Uit sjablonen/persoon.md, zoals Obsidian het zou doen: {{title}} wordt de
// naam, {{date:YYYY-MM-DD}} de datum van vandaag. Bedrijf en rol vul je in als
// je ze weet. Onder de naam komt de herkomst. Een notitie die al bestaat, wordt
// nooit overschreven.

function persoonBestand(naam) {
  return plat(naam.trim()).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function nieuwePersoon(sjabloon, { naam, bedrijf, rol }, datum) {
  let tekst = sjabloon
    .replace(/\{\{title\}\}/g, naam.replace(/\s+/g, " ").trim())
    .replace(/\{\{date(?::[^}]*)?\}\}/g, datum);
  const veld = (sleutel, waarde) => {
    if (!waarde.trim()) return;
    tekst = tekst.replace(new RegExp(`^${sleutel}:[ \\t]*$`, "m"), `${sleutel}: ${waarde.replace(/\s+/g, " ").trim()}`);
  };
  veld("bedrijf", bedrijf || "");
  veld("rol", rol || "");
  // De herkomst vlak onder de kop, vóór de uitleg uit het sjabloon.
  return tekst.replace(/^(# .+)$/m, `$1\n\nAangemaakt in de app — ${datum}, eigen zeggen, via de app.`);
}

function openPersoon(vooraf = "", koppelItem = -1) {
  sluitDetail();
  el("persoon-formulier").reset();
  el("persoon-naam").value = vooraf;
  el("persoon-formulier").dataset.koppel = String(koppelItem);
  toonPersoonBestand();
  el("persoon").hidden = false;
  el("sluier").hidden = false;
  el(vooraf ? "persoon-bedrijf" : "persoon-naam").focus();
}

function sluitPersoon() {
  if (el("persoon").hidden) return;
  el("persoon").hidden = true;
  stand.twijfelNaPersoon = null;
  verbergSluier();
}

function toonPersoonBestand() {
  const bestand = persoonBestand(el("persoon-naam").value);
  el("persoon-bestand").textContent = bestand
    ? `Komt in mensen/${bestand}.md${stand.personen.has(bestand) ? " — die bestaat al." : "."}` : "";
}

async function bewaarPersoon() {
  const sleutel = leesSleutel();
  const naam = el("persoon-naam").value.replace(/\s+/g, " ").trim();
  const bestand = persoonBestand(naam);
  if (!sleutel || !naam || !bestand) return;
  if (stand.personen.has(bestand)) { meld(`mensen/${bestand}.md bestaat al. Er is niets weggeschreven.`, true); return; }
  el("persoon-knop").disabled = true;
  meld("Bezig met aanmaken…");
  try {
    const sjabloon = await vraagGitHub("sjablonen/persoon.md", sleutel);
    const inhoud = nieuwePersoon(sjabloon, { naam, bedrijf: el("persoon-bedrijf").value, rol: el("persoon-rol").value }, iso(vandaag()));
    await wijzigBestand(`mensen/${bestand}.md`, sleutel, "Persoon toegevoegd via de app", () => inhoud, { alleenNieuw: true });
    stand.mensen.add(bestand);
    stand.personen.set(bestand, leesPersoon(inhoud, bestand));
    stand.bronnen.set(`mensen/${bestand}.md`, inhoud);
    stand.echt.set(`mensen/${bestand}.md`, inhoud);
    vulNamen();
    const twijfel = stand.twijfelNaPersoon;
    sluitPersoon();
    stand.twijfelNaPersoon = twijfel;
    const p = stand.personen.get(bestand);
    // Kwam je van een taak of afspraak, koppel de naam daar dan meteen.
    const index = Number(el("persoon-formulier").dataset.koppel);
    const item = stand.items[index];
    const zoals = item && [p.titel, p.voornaam].find((n) => naamPatroon(n).test(kaalBlok(item)));
    if (zoals) {
      await bewaarKoppeling(index, zoals, bestand);
      sluitDetail();
      meld(`Notitie voor ${p.titel} aangemaakt, en gekoppeld.`);
    } else {
      toon();
      meld(`Notitie voor ${p.titel} aangemaakt in mensen/${bestand}.md.`);
    }
    await naPersoonVanTwijfel();
  } catch (fout) {
    meld(fout.message, true);
  } finally {
    el("persoon-knop").disabled = false;
  }
}

// --- vragen aan iemand ----------------------------------------------------------------------

async function schrijfVraag({ bestand, tekst }) {
  const sleutel = leesSleutel();
  const p = stand.personen.get(bestand);
  if (!sleutel || !p || !tekst.trim()) return false;
  const regels = vinkjeRegels(tekst, iso(vandaag()), []);
  meld("Bezig met bewaren…");
  try {
    const nieuw = await schrijfOfWacht(sleutel, { soort: "vraag", pad: `mensen/${bestand}.md`,
      bericht: "Vraag toegevoegd via de app", args: { regels }, beschrijving: `vraag aan ${p.voornaam}`,
      melding: `vraag aan ${p.voornaam}`, moment: nu(), meldTekst: tekst });
    if (nieuw === null) { meldWacht("de vraag"); return true; }
    vervangBeloftes(bestand, nieuw);
    meld(`Vraag aan ${p.voornaam} bewaard.`);
    return true;
  } catch (fout) {
    meld(fout.message, true);
    return false;
  }
}

async function bewaarAntwoord(index) {
  const item = stand.items[index];
  const sleutel = leesSleutel();
  if (!item || item.bron !== "vraag" || item.af || !sleutel) return;
  const antwoord = el("antwoordveld").value;
  el("antwoordknop").disabled = true;
  meld("Bezig met bewaren…");
  try {
    const args = { eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, moment: nu(), antwoord, datum: iso(vandaag()) };
    const resultaat = await wijzigOfWacht(item, "beantwoord", args, AFVINK_BERICHT.vraag, `"${item.onderwerp}" beantwoorden`);
    sluitDetail();
    el("antwoordveld").value = "";
    if (!resultaat) { meldWacht("het antwoord"); return; }
    toon();
    meldMetTerug(`Beantwoord: ${item.onderwerp}${/[.?!]$/.test(item.onderwerp) ? "" : "."}`);
  } catch (fout) {
    meld(fout.message, true);
  } finally {
    el("antwoordknop").disabled = false;
  }
}

// --- een nieuwe afspraak --------------------------------------------------------------

function openAfspraak(dag = "", vooraf = null) {
  sluitDetail();
  sluitNieuw();
  sluitBelofte();
  el("afspraak-formulier").reset();
  el("afspraak-datum").min = iso(vandaag());
  el("afspraak-datum").value = dag && dag >= iso(vandaag()) ? dag : "";
  if (vooraf) {
    el("afspraak-tekst").value = vooraf.tekst || "";
    el("afspraak-persoon").value = vooraf.bestand || "";
  }
  vulWaar("afspraak-waar", vooraf && vooraf.waar !== undefined ? vooraf.waar : standaardWaar());
  el("afspraak").hidden = false;
  el("sluier").hidden = false;
  el("afspraak-tekst").focus();
}

function sluitAfspraak() {
  el("afspraak").hidden = true;
  verbergSluier();
}

// De tekst letterlijk. Kies je een persoon die er nog niet als link in staat,
// dan komt " met [[bestand|Voornaam]]" erachter, zodat de voorbereiding werkt.
// --- namen koppelen aan mensen/ ------------------------------------------------------------
//
// Een naam in de tekst die bij precies één notitie in mensen/ hoort, wordt een
// link: "Bram" wordt "[[bram-claes|Bram]]". Wat je leest, verandert
// niet. Telt: de volledige naam, een alias, of de voornaam als niemand anders in
// mensen/ die heeft. Met een hoofdletter, als los woord, en niet in een link.

function koppelKandidaten() {
  const kandidaten = [];
  const personen = [...stand.personen];
  for (const [bestand, p] of personen) {
    const namen = [p.titel, ...p.aliassen];
    if (personen.filter(([, q]) => plat(q.voornaam) === plat(p.voornaam)).length === 1) namen.push(p.voornaam);
    for (const naam of namen) {
      if (naam && /^\p{Lu}/u.test(naam) && naam.length >= 3) kandidaten.push({ naam, bestand });
    }
  }
  // Langste eerst, zodat "Bram Claes" voor "Bram" gaat.
  return kandidaten.sort((a, b) => b.naam.length - a.naam.length);
}

function naamPatroon(naam) {
  const veilig = naam.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\d-])${veilig}(?![\\p{L}\\d-])`, "u");
}

// De stukken tekst buiten [[links]], met hun begin.
function buitenLinks(tekst) {
  const stukken = [];
  let plek = 0;
  for (const m of tekst.matchAll(/\[\[[^\]]*\]\]/g)) {
    stukken.push([plek, tekst.slice(plek, m.index)]);
    plek = m.index + m[0].length;
  }
  stukken.push([plek, tekst.slice(plek)]);
  return stukken;
}

// Welke personen in de tekst staan zonder link: [{ naam, bestand, plek }].
function vindNamen(tekst) {
  const gevonden = [];
  for (const k of koppelKandidaten()) {
    if (gevonden.some((g) => g.bestand === k.bestand) || linktNaar(tekst, k.bestand)) continue;
    for (const [begin, stuk] of buitenLinks(tekst)) {
      const m = stuk.match(naamPatroon(k.naam));
      if (!m) continue;
      const plek = begin + m.index;
      if (gevonden.some((g) => plek < g.plek + g.naam.length && g.plek < plek + k.naam.length)) continue;
      gevonden.push({ ...k, plek });
      break;
    }
  }
  return gevonden.sort((a, b) => a.plek - b.plek);
}

function koppelNamen(tekst) {
  const gevonden = vindNamen(tekst);
  let uit = tekst;
  for (const g of [...gevonden].reverse()) {
    uit = `${uit.slice(0, g.plek)}[[${g.bestand}|${g.naam}]]${uit.slice(g.plek + g.naam.length)}`;
  }
  return { tekst: uit, gekoppeld: gevonden };
}

// Koppelt in een bestaand blok de eerste keer dat de naam als los woord buiten
// een link staat, in de tekst vóór de notities.
function koppelInBlok(markdown, eersteRegel, regelnummer, naam, bestand) {
  const regels = markdown.split("\n");
  const [begin, einde] = zoekBlok(regels, eersteRegel, regelnummer);
  const tot = eindeTaaktekst(regels, begin, einde);
  for (let i = begin; i < tot; i++) {
    for (const [start, stuk] of buitenLinks(regels[i])) {
      const m = stuk.match(naamPatroon(naam));
      if (!m) continue;
      const plek = start + m.index;
      regels[i] = `${regels[i].slice(0, plek)}[[${bestand}|${naam}]]${regels[i].slice(plek + naam.length)}`;
      return { tekst: regels.join("\n"), eersteRegel: regels[begin], regelnummer: begin + 1 };
    }
  }
  throw new Error(`"${naam}" staat niet meer zo in de afspraak. Vernieuw eerst.`);
}

function afspraakTekst(tekst, bestand) {
  const p = stand.personen.get(bestand);
  if (!p || linktNaar(tekst, bestand)) return tekst;
  return `${tekst.replace(/\s+$/, "")} met [[${bestand}|${p.voornaam}]]`;
}

// Schrijft een nieuwe afspraak weg. Geeft true als het lukte.
// `waar` is de gedeelde repo ("eigenaar/repo"), of leeg voor de eigen kluis.
// In een gedeelde repo blijft de tekst helemaal letterlijk: geen links naar
// mensen/ (die staan in de eigen kluis, niet bij de ander), en geen melding in
// de inbox, want app-nakijken koppelt alleen namen in de eigen kluis.
async function schrijfAfspraak({ tekst, datum, bestand, waar = standaardWaar() }) {
  const sleutel = leesSleutel();
  if (!sleutel || !tekst.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) return false;
  const gekoppeld = waar ? { tekst, gekoppeld: [] } : koppelNamen(tekst);
  const volTekst = waar ? tekst : afspraakTekst(gekoppeld.tekst, bestand);
  const regels = vinkjeRegels(volTekst, iso(vandaag()), [`[due:: ${datum}]`]);
  const pad = padIn(waar, "agenda.md");
  meld("Bezig met bewaren…");
  try {
    const nieuw = await schrijfOfWacht(sleutel, { soort: "afspraak", pad,
      bericht: "Afspraak toegevoegd via de app", args: { regels },
      beschrijving: `afspraak op ${korteDatum(datum)}${inWaar(waar)}`,
      ...(waar ? {} : { melding: `afspraak op ${datum}`, moment: nu(), meldTekst: volTekst }) });
    if (nieuw === null) { meldWacht("de afspraak"); return true; }
    vervangNa(pad, nieuw);
    stand.gekozenDag = datum;
    const d = vanISO(datum);
    stand.maand = new Date(d.getFullYear(), d.getMonth(), 1);
    toon();
    const namen = gekoppeld.gekoppeld.map((g) => g.naam);
    meld(`Afspraak op ${datumInZin(datum)} bewaard${inWaar(waar)}` +
      `${namen.length ? `, gekoppeld aan ${namen.join(" en ")}` : ""}.`);
    return true;
  } catch (fout) {
    meld(fout.message, true);
    return false;
  }
}

async function bewaarAfspraak() {
  el("afspraak-knop").disabled = true;
  const gelukt = await schrijfAfspraak({
    tekst: el("afspraak-tekst").value,
    datum: el("afspraak-datum").value,
    bestand: el("afspraak-persoon").value,
    waar: el("afspraak-waar").value,
  });
  el("afspraak-knop").disabled = false;
  if (gelukt) sluitAfspraak();
}

// --- een nieuwe taak ------------------------------------------------------------------

function openNieuw(vooraf = null) {
  sluitDetail();
  sluitBelofte();
  const keuze = CATEGORIEEN.includes(stand.categorie) ? stand.categorie : "";
  el("nieuw-categorie").value = keuze;
  if (vooraf) {
    el("nieuw-tekst").value = vooraf.tekst;
    el("nieuw-categorie").value = vooraf.categorie || "";
    el("nieuw-termijn").value = vooraf.termijn || "";
    el("nieuw-wacht").value = vooraf.wacht || "";
  }
  vulWaar("nieuw-waar", vooraf && vooraf.waar !== undefined ? vooraf.waar : standaardWaar());
  toonCategorieKeuze();
  el("nieuw-termijn").min = iso(vandaag());
  el("nieuw").hidden = false;
  el("sluier").hidden = false;
  el("nieuw-tekst").focus();
}

function sluitNieuw() {
  el("nieuw").hidden = true;
  verbergSluier();
}

// In een gedeelde repo is er geen categorie te kiezen (zie CATEGORIE_SAMEN).
function volledig({ tekst, categorie, termijn, waar = "" }) {
  return Boolean(tekst.trim()) && (Boolean(waar) || CATEGORIEEN.includes(categorie)) &&
    /^\d{4}-\d{2}-\d{2}$/.test(termijn || "");
}

// De categorie in "+ Taak" alleen voor de eigen kluis.
function toonCategorieKeuze() {
  const samen = Boolean(el("nieuw-waar").value);
  el("nieuw-categorie").hidden = samen;
  el("nieuw-categorie").required = !samen;
  const label = document.querySelector('label[for="nieuw-categorie"]');
  if (label) label.hidden = samen;
}

// Schrijft een nieuwe taak weg en geeft het onderwerp terug, of null als het niet lukte.
// `waar` zoals bij schrijfAfspraak.
async function schrijfNieuweTaak({ tekst, categorie, termijn, wacht, elke = "", waar = standaardWaar() }) {
  const sleutel = leesSleutel();
  if (waar) categorie = CATEGORIE_SAMEN;
  if (!sleutel || !volledig({ tekst, categorie, termijn, waar })) return null;
  meld("Bezig met toevoegen…");
  try {
    const gekoppeld = waar ? { tekst, gekoppeld: [] } : koppelNamen(tekst);
    const args = { tekst: gekoppeld.tekst, categorie, termijn, datum: iso(vandaag()), wacht: schoneNaam(wacht || ""),
      elke: HERHALINGEN.includes(elke) ? elke : "" };
    const pad = padIn(waar, "taken.md");
    const nieuw = await schrijfOfWacht(sleutel, { soort: "taak", pad, bericht: "Taak toegevoegd via de app",
      args, beschrijving: `nieuwe taak "${onderwerpVan(tekst)}"${inWaar(waar)}`,
      ...(waar ? {} : { melding: "taak", moment: nu(), meldTekst: gekoppeld.tekst }) });
    if (nieuw === null) { meldWacht("de nieuwe taak"); return onderwerpVan(tekst); }
    vervangNa(pad, nieuw);
    const onderwerp = onderwerpVan(tekst.replace(/\s+/g, " ").trim()) + inWaar(waar) +
      (gekoppeld.gekoppeld.length ? `, gekoppeld aan ${gekoppeld.gekoppeld.map((g) => g.naam).join(" en ")}` : "");
    toon();
    meld(`Toegevoegd: ${onderwerp}.`);
    return onderwerp;
  } catch (fout) {
    meld(fout.message, true);
    return null;
  }
}

async function bewaarNieuweTaak() {
  el("nieuw-knop").disabled = true;
  const gelukt = await schrijfNieuweTaak({
    tekst: el("nieuw-tekst").value,
    categorie: el("nieuw-categorie").value,
    termijn: el("nieuw-termijn").value,
    wacht: el("nieuw-wacht").value,
    elke: el("nieuw-elke").value,
    waar: el("nieuw-waar").value,
  });
  el("nieuw-knop").disabled = false;
  if (!gelukt) return;
  el("nieuw-formulier").reset();
  el("snelveld").value = "";
  toonSnel();
  sluitNieuw();
}

// --- snel invoeren in één regel -------------------------------------------------------
//
// "Paul bellen over de printers #bns @Tom ma": #… is de categorie, @… op wie je
// wacht, en de woorden op het einde de einddatum. Die vallen uit de tekst; de
// rest blijft letterlijk. Ontbreekt er iets, dan opent het gewone formulier.

const SNEL_CATEGORIE = {
  paesmans: "Paesmans", p: "Paesmans",
  bns: "BNS", b: "BNS",
  persoonlijk: "Persoonlijk", pe: "Persoonlijk",
};
const WEEKDAGEN = { zo: 0, zondag: 0, ma: 1, maandag: 1, di: 2, dinsdag: 2, wo: 3, woensdag: 3,
  do: 4, donderdag: 4, vr: 5, vrijdag: 5, za: 6, zaterdag: 6 };

function plusDagen(dagen) {
  const d = vandaag();
  d.setDate(d.getDate() + dagen);
  return iso(d);
}

// Leest een datum uit de laatste woorden. Geeft [datum, aantal woorden] of null.
function datumOpEinde(woorden) {
  const w = woorden.map((x) => x.toLowerCase().replace(/[.,;:!?]+$/, ""));
  const n = w.length;
  if (n >= 2 && w[n - 2] === "volgende" && w[n - 1] === "week") {
    return [plusDagen(((8 - vandaag().getDay()) % 7) || 7), 2];
  }
  if (n >= 3 && w[n - 3] === "over" && /^\d+$/.test(w[n - 2]) && /^dagen?$/.test(w[n - 1])) {
    return [plusDagen(Number(w[n - 2])), 3];
  }
  const laatste = w[n - 1];
  if (!laatste) return null;
  const vast = { vandaag: 0, morgen: 1, overmorgen: 2 }[laatste];
  if (vast !== undefined) return [plusDagen(vast), 1];
  if (laatste in WEEKDAGEN) {
    return [plusDagen(((WEEKDAGEN[laatste] - vandaag().getDay() + 7) % 7) || 7), 1];
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(laatste) && !Number.isNaN(vanISO(laatste).getTime())) return [laatste, 1];
  const m = laatste.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/);
  if (m) {
    const [dag, maand] = [Number(m[1]), Number(m[2])];
    let jaar = m[3] ? Number(m[3]) : vandaag().getFullYear();
    let datum = new Date(jaar, maand - 1, dag);
    if (datum.getMonth() !== maand - 1 || datum.getDate() !== dag) return null;
    if (!m[3] && datum < vandaag()) datum = new Date(++jaar, maand - 1, dag);
    return [iso(datum), 1];
  }
  return null;
}

// #samen zet een taak of afspraak in de (eerste) gedeelde repo, als dit
// toestel er een leest.
function leesSnel(regel) {
  let categorie = "";
  let wacht = "";
  let waar = standaardWaar();
  const woorden = [];
  for (const woord of regel.trim().split(/\s+/).filter(Boolean)) {
    const cat = woord.match(/^#([\p{L}]+)$/u);
    const wie = woord.match(/^@([\p{L}][\p{L}'-]*)$/u);
    if (cat && cat[1].toLowerCase() === "samen" && GEDEELD.length) waar = repoId(GEDEELD[0]);
    else if (cat && SNEL_CATEGORIE[cat[1].toLowerCase()]) categorie = SNEL_CATEGORIE[cat[1].toLowerCase()];
    else if (wie) wacht = wie[1].replace(/-/g, " ");
    else woorden.push(woord);
  }
  let termijn = "";
  const datum = datumOpEinde(woorden);
  if (datum) {
    termijn = datum[0];
    woorden.splice(woorden.length - datum[1]);
    if (/^(tegen|op|voor)$/i.test(woorden[woorden.length - 1] || "")) woorden.pop();
  }
  return { tekst: woorden.join(" "), categorie, termijn, wacht, waar };
}

// "belofte …", "belofte van …" of "afspraak …" vooraan maakt van de snelle
// regel een belofte of een afspraak. @Naam is dan de persoon, niet op wie je
// wacht; de datum op het einde is de einddatum of de dag van de afspraak.
function leesSnelSoort(regel) {
  // "taak" vooraan zegt het uitdrukkelijk; dan valt het woord weg.
  const taak = regel.trim().match(/^taak(?:\s+|$)/i);
  if (taak) return { soort: "taak", gekozen: true, ...leesSnel(regel.trim().slice(taak[0].length)) };
  const begin = regel.trim().match(/^(belofte\s+van|belofte|afspraak|vraag(?:\s+aan)?)(?:\s+|$)/i);
  if (!begin) return { soort: "taak", gekozen: false, ...leesSnel(regel) };
  const rest = regel.trim().slice(begin[0].length);
  const t = leesSnel(rest);
  const soort = /^afspraak/i.test(begin[1]) ? "afspraak" : /^vraag/i.test(begin[1]) ? "vraag" : "belofte";
  // Bij een vraag hoort een datum op het einde bij de vraag ("komt hij
  // morgen?"), en een #woord ook: alleen @Naam gaat eruit.
  if (soort === "vraag") {
    return { soort, vanAnder: false, tekst: rest.split(/\s+/).filter((w) => w && !/^@[\p{L}]/u.test(w)).join(" "),
      termijn: "", persoon: t.wacht, bestand: t.wacht ? naamNaarBestand(t.wacht) : null };
  }
  const persoon = t.wacht;
  return {
    soort,
    vanAnder: /van$/i.test(begin[1]),
    tekst: t.tekst,
    termijn: t.termijn,
    persoon,
    bestand: persoon ? naamNaarBestand(persoon) : null,
    waar: t.waar,
  };
}

function uitlegNaam(naam) {
  if (naamNaarBestand(naam)) return "";
  const zelfde = [...stand.personen.values()].filter((p) => plat(p.voornaam) === plat(naam));
  return zelfde.length > 1 ? ` (meer mensen heten zo, schrijf bv. @${zelfde[0].titel.replace(/\s+/g, "-")})` : " (niet in mensen/)";
}

function toonSnelAnders(t) {
  const p = t.bestand ? stand.personen.get(t.bestand) : null;
  const datum = t.termijn ? `${korteDatum(t.termijn)} (${relatief(t.termijn)})` : "";
  let kop;
  let nodig;
  if (t.soort === "vraag") {
    const wie = p ? `aan ${ontsnap(p.voornaam)}` : t.persoon ? `${ontsnap(t.persoon)}${ontsnap(uitlegNaam(t.persoon))}` : "<em>aan wie?</em>";
    kop = `Vraag · ${wie}`;
    nodig = !p ? "de persoon, met @Naam" : "";
  } else if (t.soort === "belofte") {
    const wie = p ? (t.vanAnder ? `van ${ontsnap(p.voornaam)}` : `van jou aan ${ontsnap(p.voornaam)}`)
      : t.persoon ? `${ontsnap(t.persoon)}${ontsnap(uitlegNaam(t.persoon))}` : "<em>met wie?</em>";
    kop = `Belofte · ${wie} · ${datum || "<em>geen einddatum</em>"}`;
    nodig = !p ? "de persoon, met @Naam" : "";
  } else {
    const wie = p ? ` · met ${ontsnap(p.voornaam)}` : t.persoon ? ` · ${ontsnap(t.persoon)}${ontsnap(uitlegNaam(t.persoon))}` : "";
    const namen = t.waar ? [] : vindNamen(t.tekst).filter((g) => g.bestand !== t.bestand).map((g) => g.naam);
    kop = `Afspraak${ontsnap(inWaar(t.waar))} · ${datum || "<em>geen datum</em>"}${wie}${namen.length ? ` · koppelt ${ontsnap(namen.join(", "))}` : ""}`;
    nodig = !t.termijn ? "een datum op het einde, zoals morgen, vr of 21/12" : "";
  }
  return `<div class="soort">${kop}</div><div>${opmaak(t.tekst) || "<em>nog geen tekst</em>"}</div>` +
    (nodig ? `<div class="zacht klein">Nog nodig: ${nodig}. Of druk op Enter voor het formulier.</div>` : "");
}

function toonSnel() {
  const regel = el("snelveld").value;
  const vak = el("snel-voorbeeld");
  vak.hidden = !regel.trim();
  if (!regel.trim()) return;
  const soort = leesSnelSoort(regel);
  if (soort.soort !== "taak") { vak.innerHTML = toonSnelAnders(soort); return; }
  if (moetKiezen(soort)) { vak.innerHTML = toonSnelKeuze(soort); return; }
  const t = soort;
  const delen = [
    `Taak${ontsnap(inWaar(t.waar))} · ${t.categorie || "<em>geen categorie</em>"}`,
    t.termijn ? `${korteDatum(t.termijn)} (${relatief(t.termijn)})` : "<em>geen einddatum</em>",
  ];
  if (t.wacht) {
    const zelfde = [...stand.personen.values()].filter((p) => plat(p.voornaam) === plat(t.wacht));
    const uitleg = naamNaarBestand(t.wacht) ? ""
      : zelfde.length > 1 ? ` (meer mensen heten zo, schrijf bv. @${zelfde[0].titel.replace(/\s+/g, "-")})`
      : " (niet in mensen/)";
    delen.push(`wacht op ${ontsnap(t.wacht)}${ontsnap(uitleg)}`);
  }
  const teKoppelen = t.waar ? [] : vindNamen(t.tekst).map((g) => g.naam);
  if (teKoppelen.length) delen.push(`koppelt ${ontsnap(teKoppelen.join(", "))}`);
  if (t.waar) delen[0] = `Taak${ontsnap(inWaar(t.waar))}`;
  const nodig = [!t.categorie && !t.waar && "#paesmans, #bns of #persoonlijk", !t.termijn && "een datum op het einde, zoals morgen, vr of 21/12"]
    .filter(Boolean);
  vak.innerHTML = `<div class="soort">${delen.join(" · ")}</div><div>${opmaak(t.tekst) || "<em>nog geen tekst</em>"}</div>` +
    (nodig.length ? `<div class="zacht klein">Nog nodig: ${nodig.join("; ")}. Of druk op Enter voor het formulier.</div>` : "");
}

// Namen om aan te klikken terwijl je "@…" typt: de voornaam, of de volledige
// naam met streepjes als die voornaam twee keer voorkomt.
function snelNamen() {
  const personen = [...stand.personen.values()];
  return personen.map((p) =>
    personen.filter((q) => plat(q.voornaam) === plat(p.voornaam)).length === 1 ? p.voornaam : p.titel.replace(/\s+/g, "-"));
}

function toonSuggesties() {
  const veld = el("snelveld");
  const vak = el("snel-namen");
  const voor = veld.value.slice(0, veld.selectionStart ?? veld.value.length);
  const m = voor.match(/(?:^|\s)@([\p{L}'-]*)$/u);
  if (!m) { vak.hidden = true; vak.innerHTML = ""; return; }
  const zoek = plat(m[1].replace(/-/g, " "));
  const namen = snelNamen()
    .filter((n) => plat(n.replace(/-/g, " ")).startsWith(zoek) || plat(n.replace(/-/g, " ")).split(" ").some((d) => d.startsWith(zoek)))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 8);
  if (!namen.length || (namen.length === 1 && namen[0] === m[1])) { vak.hidden = true; vak.innerHTML = ""; return; }
  vak.innerHTML = namen.map((n) => `<button type="button" class="chip" data-naam="${ontsnap(n)}">@${ontsnap(n)}</button>`).join("");
  vak.hidden = false;
}

function kiesNaam(naam) {
  const veld = el("snelveld");
  const plek = veld.selectionStart ?? veld.value.length;
  const voor = veld.value.slice(0, plek).replace(/@[\p{L}'-]*$/u, `@${naam} `);
  const na = veld.value.slice(plek).replace(/^[\p{L}'-]*\s?/u, "");
  veld.value = voor + na;
  veld.focus();
  veld.setSelectionRange(voor.length, voor.length);
  toonSnel();
  toonSuggesties();
}

// In een gedeelde repo kiest wie het intikt altijd zelf: taak of afspraak.
// Alleen "afspraak …" of "taak …" vooraan zegt het al.
function moetKiezen(soort) {
  return soort.soort === "taak" && !soort.gekozen && Boolean(soort.waar);
}

// De datum op het einde is voor een taak de einddatum, voor een afspraak de
// dag zelf: de knoppen zeggen het allebei.
function toonSnelKeuze(soort) {
  const dag = soort.termijn ? korteDatum(soort.termijn) : "";
  return `<div class="soort">Taak of afspraak?</div><div>${opmaak(soort.tekst) || "<em>nog geen tekst</em>"}</div>` +
    `<div class="snel-keuze"><button type="button" class="knop knop-tweede" data-snel-als="taak">` +
    `${dag ? `Taak, af tegen ${ontsnap(dag)}` : "Taak"}</button>` +
    `<button type="button" class="knop knop-tweede" data-snel-als="afspraak">` +
    `${dag ? `Afspraak op ${ontsnap(dag)}` : "Afspraak"}</button></div>`;
}

// Zet "taak" of "afspraak" vooraan de regel en bewaart ze dan.
function snelAls(soort) {
  el("snelveld").value = `${soort} ${el("snelveld").value.trim()}`;
  toonSnel();
  bewaarSnel();
}

async function bewaarSnel() {
  const soort = leesSnelSoort(el("snelveld").value);
  if (moetKiezen(soort)) { if (soort.tekst.trim()) toonSnel(); return; }
  let gelukt;
  if (soort.soort === "belofte") {
    if (!soort.tekst.trim() && !soort.bestand) return;
    if (!soort.bestand || !soort.tekst.trim()) { openBelofte(soort.bestand || "", soort); return; }
    el("snelknop").disabled = true;
    gelukt = await schrijfBelofte(soort);
  } else if (soort.soort === "vraag") {
    if (!soort.tekst.trim() || !soort.bestand) { toonSnel(); return; }
    el("snelknop").disabled = true;
    gelukt = await schrijfVraag({ bestand: soort.bestand, tekst: soort.tekst });
  } else if (soort.soort === "afspraak") {
    if (!soort.tekst.trim()) return;
    if (!soort.termijn) { openAfspraak("", soort); return; }
    el("snelknop").disabled = true;
    gelukt = await schrijfAfspraak({ tekst: soort.tekst, datum: soort.termijn, bestand: soort.bestand || "", waar: soort.waar });
  } else {
    const t = soort;
    if (!t.tekst.trim()) return;
    if (!volledig(t)) { openNieuw(t); return; }
    el("snelknop").disabled = true;
    gelukt = await schrijfNieuweTaak(t);
  }
  el("snelknop").disabled = false;
  if (gelukt) { el("snelveld").value = ""; toonSnel(); toonSuggesties(); }
}

// --- een gedachte naar de inbox ------------------------------------------------------
//
// Een gedachte gaat niet meteen naar het dagboek: dicteren maakt fouten, en
// een dagnotitie wordt nooit herschreven. Ze komt letterlijk onderaan
// inbox/gedachten.md, onder een kop met de datum en het uur. Bij `verwerken`
// kijkt Claude ze samen met hem na en zet ze daarna in de dagnotitie van die
// dag, onder "## Hersenspinsels". De app voegt alleen toe aan het einde.

const GEDACHTEN = "inbox/gedachten.md";
const GEDACHTEN_KOP = `# Gedachten uit de app

Wat via de app binnenkwam, letterlijk zoals het getypt of gedicteerd werd. Nog
niet nagekeken. Bij \`verwerken\` gaat elke gedachte, nagekeken met hem, naar
de dagnotitie van die dag onder \`## Hersenspinsels\`, en verdwijnt ze hier.
`;

function uur(d) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function voegGedachteToe(markdown, moment, tekst) {
  const schoon = tekst.replace(/\r\n?/g, "\n").replace(/^\s*\n|\s+$/g, "");
  return `${markdown.replace(/\s*$/, "")}\n\n## ${moment}\n\n${schoon}\n`;
}

// Schrijft de gedachte weg, of zet ze zonder bereik in de wachtrij, met het
// uur van nu. Geeft false als ze wacht.
async function schrijfGedachte(sleutel, d, tekst) {
  const moment = `${iso(d)} ${uur(d)}`;
  const nieuw = await schrijfOfWacht(sleutel, { soort: "gedachte", pad: GEDACHTEN, bericht: "Gedachte in de inbox via de app",
    args: { moment, tekst }, beschrijving: `gedachte van ${moment.slice(11)}` });
  return nieuw !== null;
}

// De gedachten die nog in de wachtrij staan, in volgorde.
function wachtendeGedachten() {
  return leesWachtrij().filter((o) => o.soort === "gedachte" && !o.fout)
    .map((o) => ({ moment: o.args.moment, tekst: o.args.tekst.replace(/\r\n?/g, "\n").replace(/^\s*\n|\s+$/g, "") }));
}

// --- gedachten die nog niet verwerkt zijn ------------------------------------------------
//
// Elke gedachte staat onder "## JJJJ-MM-DD UU:MM". Een commentaar op één regel
// eronder ("<!-- Bewerkt … -->") hoort bij haar geschiedenis, niet bij haar tekst:
// `verwerken` toont het, maar het gaat niet naar het dagboek.

const GEDACHTE_KOP = /^## (\d{4}-\d{2}-\d{2} \d{2}:\d{2})\s*$/;
const LOS_COMMENTAAR = /^<!--.*-->\s*$/;

function leesGedachten(markdown) {
  const regels = markdown.split(/\r?\n/);
  const gedachten = [];
  let huidige = null;
  for (const regel of regels) {
    const kop = regel.match(GEDACHTE_KOP);
    if (kop) {
      huidige = { moment: kop[1], regels: [], geschiedenis: [] };
      gedachten.push(huidige);
    } else if (/^#{1,2} /.test(regel)) {
      huidige = null;
    } else if (huidige) {
      if (LOS_COMMENTAAR.test(regel)) huidige.geschiedenis.push(regel.trim());
      else huidige.regels.push(regel);
    }
  }
  return gedachten.map((g) => ({
    moment: g.moment,
    tekst: g.regels.join("\n").replace(/^\s*\n|\s+$/g, ""),
    geschiedenis: g.geschiedenis,
  }));
}

// Bewerkt de zoveelste gedachte (vanaf 0), alleen met een opmerking. Haar kop
// blijft; de nieuwe tekst komt letterlijk in haar plaats, met daaronder de
// eerdere commentaren en een nieuw: de opmerking en wat er stond.
function bewerkGedachte(markdown, volgnummer, moment, nieuweTekst, opmerking, nu) {
  const reden = opmerking.split(/\r?\n/).map((r) => r.trim()).filter(Boolean).join(" / ");
  if (!reden) throw new Error("Zeg waarom de gedachte verandert. Er is niets weggeschreven.");
  const schoon = nieuweTekst.replace(/\r\n?/g, "\n").replace(/^\s*\n|\s+$/g, "");
  if (!schoon) throw new Error("Een gedachte heeft een tekst nodig. Er is niets weggeschreven.");
  const regels = markdown.split("\n");
  const koppen = regels.map((r, i) => (GEDACHTE_KOP.test(r) ? i : -1)).filter((i) => i !== -1);
  const kop = koppen[volgnummer];
  if (kop === undefined || regels[kop].match(GEDACHTE_KOP)[1] !== moment) {
    throw new Error("Die gedachte staat niet meer zo in het bestand. Ze is misschien al verwerkt.");
  }
  let einde = regels.findIndex((r, i) => i > kop && /^#{1,2} /.test(r));
  if (einde === -1) einde = regels.length;
  const oud = leesGedachten(regels.slice(kop, einde).join("\n"))[0];
  if (oud.tekst.replace(/\s+/g, " ").trim() === schoon.replace(/\s+/g, " ").trim()) {
    throw new Error("Er is niets veranderd. Er is niets weggeschreven.");
  }
  const veilig = (t) => t.replace(/--+>/g, (m) => m.replace(/-/g, "‑"));
  const was = oud.tekst.split("\n").map((r) => r.trim()).filter(Boolean).join(" / ");
  const nieuw = ["", schoon, "", ...oud.geschiedenis,
    `<!-- Bewerkt ${nu}, eigen zeggen, via de app: ${veilig(reden)}. Was: ${veilig(was)} -->`];
  if (einde < regels.length) nieuw.push("");
  regels.splice(kop + 1, einde - kop - 1, ...nieuw);
  return regels.join("\n").replace(/\n*$/, "\n");
}

// Haalt de zoveelste gedachte (vanaf 0) weg, alleen met een opmerking. Er gaat
// niets verloren: boven de eerste gedachte komt een commentaar met haar uur, de
// opmerking en wat er stond, en de commentaren van eerdere bewerkingen. Daar
// hoort het bij geen enkele gedachte; `verwerken` toont het en haalt het weg.
function verwijderGedachte(markdown, volgnummer, moment, opmerking, nu) {
  const reden = opmerking.split(/\r?\n/).map((r) => r.trim()).filter(Boolean).join(" / ");
  if (!reden) throw new Error("Zeg waarom de gedachte weg mag. Er is niets weggeschreven.");
  const regels = markdown.split("\n");
  const koppen = regels.map((r, i) => (GEDACHTE_KOP.test(r) ? i : -1)).filter((i) => i !== -1);
  const kop = koppen[volgnummer];
  if (kop === undefined || regels[kop].match(GEDACHTE_KOP)[1] !== moment) {
    throw new Error("Die gedachte staat niet meer zo in het bestand. Ze is misschien al verwerkt.");
  }
  let einde = regels.findIndex((r, i) => i > kop && /^#{1,2} /.test(r));
  if (einde === -1) einde = regels.length;
  const oud = leesGedachten(regels.slice(kop, einde).join("\n"))[0];
  const veilig = (t) => t.replace(/--+>/g, (m) => m.replace(/-/g, "‑"));
  const was = oud.tekst.split("\n").map((r) => r.trim()).filter(Boolean).join(" / ");
  const commentaar = [
    `<!-- Gedachte van ${moment} weggehaald ${nu}, eigen zeggen, via de app: ${veilig(reden)}. Was: ${veilig(was)} -->`,
    ...oud.geschiedenis,
  ];
  regels.splice(kop, einde - kop);
  while (kop < regels.length && kop > 0 && regels[kop - 1].trim() === "" && regels[kop] !== undefined && regels[kop].trim() === "") regels.splice(kop, 1);
  let eerste = regels.findIndex((r) => GEDACHTE_KOP.test(r));
  if (eerste === -1) {
    while (regels.length && regels[regels.length - 1].trim() === "") regels.pop();
    regels.push("", ...commentaar, "");
  } else {
    const voor = eerste > 0 && regels[eerste - 1].trim() !== "" ? [""] : [];
    regels.splice(eerste, 0, ...voor, ...commentaar, "");
  }
  return regels.join("\n").replace(/\n*$/, "\n");
}

async function toonGedachten() {
  const doel = el("gedachten-lijst");
  const sleutel = leesSleutel();
  if (!sleutel) return;
  doel.innerHTML = `<li class="leeg">Bezig met lezen…</li>`;
  // Wat nog op bereik wacht: bovenaan, zonder Bewerken of Verwijderen (dat kan
  // pas als ze in de kluis staat; weggooien kan in de balk bovenaan).
  const wachtend = () => wachtendeGedachten().map((g) => `<li>
      <div class="soort">${ontsnap(g.moment)} · <span class="op-toestel">wacht op bereik</span></div>
      <div class="gedachte-tekst">${ontsnap(g.tekst).replace(/\n/g, "<br>")}</div>
    </li>`).reverse().join("");
  try {
    const tekst = await vraagGitHub(GEDACHTEN, sleutel).catch((fout) => {
      if (/Geen toegang/.test(fout.message)) return "";
      throw fout;
    });
    stand.gedachten = leesGedachten(tekst);
    doel.innerHTML = (wachtend() + stand.gedachten.map((g, k) => `<li data-gedachte="${k}">
      <div class="soort">${ontsnap(g.moment)} · <button type="button" class="knop-link klein" data-gedachte-bewerk="${k}">Bewerken</button> · <button type="button" class="knop-link klein gevaar" data-gedachte-weg="${k}">Verwijderen</button></div>
      <div class="gedachte-tekst">${ontsnap(g.tekst).replace(/\n/g, "<br>")}</div>
      ${g.geschiedenis.length ? `<div class="zacht klein">${g.geschiedenis.length === 1 ? "Eén keer" : `${g.geschiedenis.length} keer`} bewerkt</div>` : ""}
    </li>`).reverse().join("")) || `<li class="leeg">Er wacht geen gedachte meer.</li>`;
  } catch (fout) {
    const zonder = fout.netwerk ? "Geen bereik: de gedachten in de kluis zijn nu niet te lezen." : fout.message;
    doel.innerHTML = wachtend() + `<li class="leeg">${ontsnap(zonder)}</li>`;
  }
}

function toonGedachteBewerken(k, weg = false) {
  const li = el("gedachten-lijst").querySelector(`[data-gedachte="${k}"]`);
  const g = (stand.gedachten || [])[k];
  if (!li || !g || li.querySelector("form")) return;
  const vak = document.createElement("form");
  vak.className = "notitieformulier notitie-bewerk";
  vak.dataset.gedachte = String(k);
  if (weg) {
    vak.dataset.weg = "ja";
    vak.innerHTML = `<textarea rows="2" required aria-label="Waarom de gedachte weg mag" placeholder="Waarom (verplicht)" data-veld="reden"></textarea>
    <div class="knoppenrij"><button type="submit" class="knop knop-gevaar">Verwijderen</button>
    <button type="button" class="knop-link" data-gedachte-annuleer>Annuleren</button></div>
    <p class="zacht klein">De gedachte gaat niet naar het dagboek. Wat er stond komt met je opmerking in een commentaar bovenaan; bij het verwerken zie je het nog één keer.</p>`;
    li.appendChild(vak);
    vak.querySelector("[data-veld=reden]").focus();
    return;
  }
  vak.innerHTML = `<textarea rows="4" required aria-label="Gedachte bewerken" data-veld="tekst"></textarea>
    <textarea rows="2" required aria-label="Waarom de gedachte verandert" placeholder="Waarom (verplicht)" data-veld="reden"></textarea>
    <div class="knoppenrij"><button type="submit" class="knop">Bewaren</button>
    <button type="button" class="knop-link" data-gedachte-annuleer>Annuleren</button></div>
    <p class="zacht klein">Het uur blijft. Je opmerking en de oude tekst komen in een commentaar eronder; bij het verwerken zie je het, maar het gaat niet naar het dagboek.</p>`;
  vak.querySelector("[data-veld=tekst]").value = g.tekst;
  li.querySelector(".gedachte-tekst").hidden = true;
  li.appendChild(vak);
  vak.querySelector("[data-veld=tekst]").focus();
}

async function bewaarGedachteBewerking(vak) {
  const k = Number(vak.dataset.gedachte);
  const g = (stand.gedachten || [])[k];
  const sleutel = leesSleutel();
  const weg = Boolean(vak.dataset.weg);
  const tekst = weg ? "" : vak.querySelector("[data-veld=tekst]").value;
  const reden = vak.querySelector("[data-veld=reden]").value;
  if (!g || !sleutel || (!weg && !tekst.trim()) || !reden.trim()) return;
  const knop = vak.querySelector("[type=submit]");
  knop.disabled = true;
  meld(weg ? "Bezig met verwijderen…" : "Bezig met bewaren…");
  try {
    await wijzigMetTerug(GEDACHTEN, sleutel, weg ? "Gedachte verwijderd via de app" : "Gedachte bewerkt via de app",
      (inhoud) => (weg ? verwijderGedachte(inhoud, k, g.moment, reden, nu())
        : bewerkGedachte(inhoud, k, g.moment, tekst, reden, nu())));
    meldMetTerug(weg ? `Gedachte van ${g.moment} verwijderd. Ze staat nog als commentaar in het bestand.`
      : `Gedachte van ${g.moment} bewerkt.`);
    await toonGedachten();
  } catch (fout) {
    knop.disabled = false;
    meld(fout.message, true);
  }
}

// --- terugblik op de week --------------------------------------------------------------------
//
// Uit de commits van de voorbije zeven dagen op main: wat er via de app
// gebeurde, per soort, met het bericht dat de app zelf schreef. Welke taak het
// was, staat in de wijziging van de commit; die wordt pas opgehaald als je een
// soort openklapt.

const TERUGBLIK_SOORTEN = [
  ["ongedaan", "Ongedaan gemaakt", /^Ongedaan gemaakt via de app|ongedaan gemaakt$/],
  ["afgevinkt", "Afgevinkt", /afgevinkt via de app$/],
  ["beantwoord", "Vragen beantwoord", /beantwoord via de app$/],
  ["toegevoegd", "Toegevoegd", /toegevoegd via de app$/],
  ["verplaatst", "Verplaatst", /verplaatst via de app$/],
  ["bewerkt", "Bewerkt", /bewerkt via de app$/],
  ["gekoppeld", "Gekoppeld aan een persoon", /gekoppeld aan .* via de app$/],
  ["verwijderd", "Verwijderd", /verwijderd via de app$/],
  ["notitie", "Notities", /^Notitie bij een .* via de app$/],
  ["wacht", "Wachten op een ander", /wacht (niet meer|op een ander), via de app$/],
  ["gedachte", "Gedachten", /^Gedachte in de inbox via de app$/],
];

function soortVanBericht(bericht) {
  const eerste = bericht.split("\n")[0].trim();
  const soort = TERUGBLIK_SOORTEN.find(([, , patroon]) => patroon.test(eerste));
  return soort ? soort[0] : null;
}

// De regels die erbij kwamen in een wijziging, schoongemaakt tot iets leesbaars:
// zonder "- [ ]", velden en het begin van een notitie.
// Staat het vinkje buiten de context van de wijziging, en is de versie van het
// bestand na de commit meegegeven, dan wordt het daarin opgezocht, vanaf de
// regel die erbij kwam naar boven.
function regelsUitPatch(patch, soort, bestand = null) {
  const alle = (patch || "").split("\n");
  const nieuweRegels = bestand ? bestand.split("\n") : null;
  let nummer = 0; // regelnummer in de nieuwe versie
  const kies = {
    afgevinkt: (r) => /✅/.test(r),
    toegevoegd: (r) => /^- \[ \]/.test(r),
    verplaatst: (r) => /Verplaatst van|Einddatum /.test(r),
    verwijderd: (r) => /weggehaald/.test(r),
    notitie: (r) => NOTITIE.test(r),
    bewerkt: (r) => /Bewerkt/.test(r),
    gedachte: (r) => r.trim() && !/^## /.test(r),
  }[soort] || ((r) => r.trim());
  const schoon = (r) => kaal(r
    .replace(/^\s*<!--\s*/, "").replace(/\s*-->\s*$/, "")
    .replace(/^\s*- \[[ xX]\]\s*/, "")
    .replace(/^\s*- Notitie [\d-]+(?: [\d:]+)?, via de app: ?/, "")
    .replace(/\s*\[(due|cat|door|wacht|elke)::[^\]]*\]/g, "")
    .trim());
  const uit = [];
  let vinkje = ""; // de eerste regel van het laatste vinkje erboven, ook als context
  const titel = (inhoud) => onderwerpVan(schoon(inhoud).replace(/\s*✅ \S+/, "").replace(/\s—\s*\d{4}.*$/, ""));
  for (const r of alle) {
    const kop = r.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
    if (kop) { nummer = Number(kop[1]) - 1; vinkje = ""; continue; }
    if (r.startsWith("+++") || r.startsWith("---") || r.startsWith("\\")) continue;
    if (!r.startsWith("-")) nummer++;
    const inhoud = r.slice(1);
    if (/^- \[[ xX]\]/.test(inhoud) && !r.startsWith("-")) vinkje = titel(inhoud);
    if (!r.startsWith("+") || !kies(inhoud)) continue;
    const regel = schoon(inhoud);
    if (!regel) continue;
    // Bij een notitie, verplaatsing of bewerking: waar ze bij hoort, ervoor.
    let bij = vinkje;
    if (!bij && nieuweRegels) {
      for (let i = nummer - 2; i >= 0; i--) {
        if (/^- \[[ xX]\]/.test(nieuweRegels[i])) { bij = titel(nieuweRegels[i]); break; }
        if (!/^\s+\S/.test(nieuweRegels[i])) break;
      }
    }
    const erbij = ["verplaatst", "notitie", "bewerkt"].includes(soort) && bij && !/^- \[/.test(inhoud);
    uit.push(erbij ? `${bij} → ${regel}` : regel);
  }
  return uit;
}

async function leesWeek(sleutel) {
  if (!KLUIS) return [];
  const sinds = vandaag();
  sinds.setDate(sinds.getDate() - 7);
  const commits = [];
  for (let pagina = 1; pagina <= 5; pagina++) {
    const url = `https://api.github.com/repos/${KLUIS.eigenaar}/${KLUIS.repo}/commits` +
      `?sha=${KLUIS.tak}&since=${sinds.toISOString()}&per_page=100&page=${pagina}`;
    const antwoord = await fetch(url, { headers: koppen(sleutel), cache: "no-store" });
    if (!antwoord.ok) throw new Error(`De geschiedenis kon niet gelezen worden (${antwoord.status}).`);
    const deel = await antwoord.json();
    commits.push(...deel);
    if (deel.length < 100) break;
  }
  return commits.map((c) => ({ sha: c.sha, bericht: c.commit.message, datum: c.commit.author.date, soort: soortVanBericht(c.commit.message) }));
}

async function openTerugblik() {
  sluitDetail();
  el("terugblik").hidden = false;
  el("sluier").hidden = false;
  const doel = el("terugblik-inhoud");
  doel.innerHTML = `<p class="zacht">Bezig met lezen…</p>`;
  try {
    const commits = (await leesWeek(leesSleutel())).filter((c) => !/^(Melding in de inbox|Twijfel opgelost) via de app/.test(c.bericht));
    stand.week = commits;
    const viaApp = commits.filter((c) => c.soort);
    const anders = commits.length - viaApp.length;
    const per = TERUGBLIK_SOORTEN.map(([sleutel, naam]) => [sleutel, naam, viaApp.filter((c) => c.soort === sleutel)])
      .filter(([, , lijst]) => lijst.length);
    doel.innerHTML = (per.length ? per.map(([sleutel, naam, lijst]) => `<details class="sectie" data-terugblik="${sleutel}">
        <summary><span>${naam}</span><span class="aantal">${lijst.length}</span></summary>
        <ul class="notitielijst" data-terugblik-lijst="${sleutel}"><li class="leeg">Bezig met lezen…</li></ul>
      </details>`).join("") : `<p class="zacht">De voorbije zeven dagen gebeurde er niets via de app.</p>`) +
      `<p class="zacht klein">${anders ? `Daarnaast ${anders === 1 ? "één andere wijziging" : `${anders} andere wijzigingen`} in de kluis, niet via de app (Claude of Obsidian).` : ""}</p>`;
  } catch (fout) {
    doel.innerHTML = `<p class="zacht">${ontsnap(fout.message)}</p>`;
  }
}

async function toonTerugblikSoort(sleutel) {
  const vak = el("terugblik-inhoud").querySelector(`[data-terugblik-lijst="${sleutel}"]`);
  if (!vak || vak.dataset.gelezen) return;
  vak.dataset.gelezen = "ja";
  const lijst = (stand.week || []).filter((c) => c.soort === sleutel).slice(0, 40);
  const sleutelGH = leesSleutel();
  try {
    const details = await Promise.all(lijst.map(async (c) => {
      const antwoord = await fetch(`https://api.github.com/repos/${KLUIS.eigenaar}/${KLUIS.repo}/commits/${c.sha}`,
        { headers: koppen(sleutelGH) });
      if (!antwoord.ok) return { c, regels: [], pad: "" };
      const commit = await antwoord.json();
      const bestanden = commit.files || [];
      const regels = [];
      for (const b of bestanden) {
        let r = regelsUitPatch(b.patch, sleutel);
        // Geen vinkje in de context: de versie na de commit lezen en daarin zoeken.
        if (["verplaatst", "notitie", "bewerkt"].includes(sleutel) && r.some((x) => !x.includes(" → "))) {
          const versie = await fetch(`${apiUrl(b.filename)}?ref=${c.sha}`, {
            headers: { ...koppen(sleutelGH), Accept: "application/vnd.github.raw+json" } });
          if (versie.ok) r = regelsUitPatch(b.patch, sleutel, await versie.text());
        }
        regels.push(...r);
      }
      return { c, pad: bestanden.map((b) => b.filename).join(", "), regels };
    }));
    vak.innerHTML = details.map(({ c, regels, pad }) => {
      const d = new Date(c.datum);
      const wanneer = `${DAGEN[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1} ${uur(d)}`;
      const wat = regels.length ? regels.slice(0, 3).map((r) => `<div>${opmaak(r.length > 160 ? `${r.slice(0, 157)}…` : r)}</div>`).join("")
        : `<div class="zacht">${ontsnap(c.bericht.split("\n")[0])}</div>`;
      return `<li><div class="soort">${wanneer} · ${ontsnap(pad)}</div>${wat}</li>`;
    }).join("") + (stand.week.filter((c) => c.soort === sleutel).length > 40 ? `<li class="leeg">En meer; alleen de nieuwste 40 staan hier.</li>` : "");
  } catch (fout) {
    vak.innerHTML = `<li class="leeg">${ontsnap(fout.message)}</li>`;
  }
}

function sluitTerugblik() {
  el("terugblik").hidden = true;
  verbergSluier();
}

const GEDACHTE_KLAD = "overzicht.gedachte";

function openGedachte() {
  sluitDetail();
  sluitNieuw();
  sluitBelofte();
  try { el("gedachte-tekst").value = localStorage.getItem(GEDACHTE_KLAD) || el("gedachte-tekst").value; } catch { /* niets */ }
  el("gedachte").hidden = false;
  el("sluier").hidden = false;
  el("gedachte-tekst").focus();
  toonGedachten();
}

function sluitGedachte() {
  el("gedachte").hidden = true;
  verbergSluier();
}

async function bewaarGedachte() {
  const sleutel = leesSleutel();
  const tekst = el("gedachte-tekst").value;
  if (!sleutel || !tekst.trim()) return;
  el("gedachte-knop").disabled = true;
  meld("Bezig met bewaren…");
  try {
    const d = new Date();
    const weg = await schrijfGedachte(sleutel, d, tekst);
    el("gedachte-tekst").value = "";
    try { localStorage.removeItem(GEDACHTE_KLAD); } catch { /* niets */ }
    sluitGedachte();
    if (weg) meld(`Gedachte bewaard om ${uur(d)}. Ze wordt nagekeken bij het verwerken op de computer.`);
    else meldWacht(`de gedachte van ${uur(d)}`);
  } catch (fout) {
    meld(fout.message, true);
  } finally {
    el("gedachte-knop").disabled = false;
  }
}

el("gedachte-tekst").addEventListener("input", () => {
  try { localStorage.setItem(GEDACHTE_KLAD, el("gedachte-tekst").value); } catch { /* niets */ }
});

// --- gebeurtenissen ----------------------------------------------------------------------

el("sleutelformulier").addEventListener("submit", (gebeurtenis) => {
  gebeurtenis.preventDefault();
  const sleutel = el("sleutelveld").value.trim();
  if (!sleutel) return;
  if (!bewaarSleutel(sleutel)) {
    meld("Deze browser laat niet toe dat de sleutel bewaard wordt.", true);
    return;
  }
  bewaarVervaldatum(el("sleutel-vervalt").value);
  // Een nieuwe sleutel kan andere repo's mogen: opnieuw zoeken.
  bewaarKluizen(null);
  el("sleutelveld").value = "";
  el("sleutel-vervalt").value = "";
  laad();
});

// Een nieuwe sleutel plakken, zonder de oude eerst te vergeten: de kopie en
// wat wacht, blijven staan.
document.addEventListener("click", (g) => {
  if (g.target.closest("[data-nieuwe-sleutel]")) {
    el("sleutel").hidden = false;
    el("sleutelveld").focus();
  } else if (g.target.closest("[data-repos-zoek]")) {
    bewaarKluizen(null);
    laad();
  } else if (g.target.closest("[data-repos-wijzig]")) {
    el("repos-eigen").value = KLUIS ? repoId(KLUIS) : "";
    el("repos-gedeeld").value = GEDEELD.map(repoId).join("\n");
    el("reposformulier").hidden = false;
    el("repos-eigen").focus();
  } else if (g.target.closest("[data-verval-wijzig]")) {
    el("vervalveld").value = leesVervaldatum();
    el("vervalformulier").hidden = false;
    el("vervalveld").focus();
  }
});
el("vervalformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarVervaldatum(el("vervalveld").value);
  el("vervalformulier").hidden = true;
  toonSleutelStand();
});
el("verval-annuleer").addEventListener("click", () => { el("vervalformulier").hidden = true; });

// Zelf invullen welke repo's dit toestel leest, als zoeken ze niet vindt.
el("reposformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  const eigenVeld = el("repos-eigen").value.trim();
  const eigen = eigenVeld ? leesRepoVeld(eigenVeld) : null;
  const regels = el("repos-gedeeld").value.split(/[\n,]+/).map((r) => r.trim()).filter(Boolean);
  const gedeeld = regels.map(leesRepoVeld);
  if ((eigenVeld && !eigen) || gedeeld.some((r) => !r)) {
    meld('Schrijf een repo als "eigenaar/naam", één per regel.', true);
    return;
  }
  if (!eigen && !gedeeld.length) {
    meld("Vul minstens één repo in.", true);
    return;
  }
  // De tak blijft wat al gekend was; anders main.
  const tak = (r) => ({ ...r, tak: [KLUIS, ...GEDEELD].find((k) => k && repoId(k) === repoId(r))?.tak || "main" });
  bewaarKluizen({ kluis: eigen && tak(eigen), gedeeld: gedeeld.filter((r) => !eigen || repoId(r) !== repoId(eigen)).map(tak) });
  el("reposformulier").hidden = true;
  laad();
});
el("repos-annuleer").addEventListener("click", () => { el("reposformulier").hidden = true; });

el("vernieuwen").addEventListener("click", laad);
el("vergeten").addEventListener("click", () => {
  // Alles wat van de kluis op dit toestel staat, gaat weg: ook wat nog wacht.
  const wacht = leesWachtrij().filter((o) => !o.fout).length;
  let klad = "";
  try { klad = localStorage.getItem(GEDACHTE_KLAD) || ""; } catch { /* niets */ }
  const verloren = [wacht === 1 ? "één wijziging die nog op bereik wacht" : wacht ? `${wacht} wijzigingen die nog op bereik wachten` : "",
    klad.trim() ? "een gedachte die nog niet bewaard is" : ""].filter(Boolean);
  if (verloren.length && !confirm(`Op dit toestel staat nog ${verloren.join(" en ")}. Die gaan verloren. Toch alles vergeten?`)) return;
  vergeetSleutel();
  toonWachtrij();
  stand.items = [];
  laad();
});

window.addEventListener("hashchange", () => {
  sluitDetail();
  toon();
});

el("tegels").addEventListener("click", (g) => {
  const knop = g.target.closest("[data-tegel]");
  if (!knop) return;
  stand.tegel = stand.tegel === knop.dataset.tegel ? null : knop.dataset.tegel;
  toon();
});

el("filters").addEventListener("click", (g) => {
  const chip = g.target.closest("[data-categorie]");
  if (!chip) return;
  stand.categorie = chip.dataset.categorie;
  toon();
});

el("filters").addEventListener("change", (g) => {
  if (g.target.id !== "persoonkeuze") return;
  stand.persoon = g.target.value;
  toon();
});

document.addEventListener("click", (g) => {
  if (g.target.closest(".terugzetten")) { draaiWijzigingTerug(); return; }
  const belofteBij = g.target.closest("[data-belofte-bij]");
  if (belofteBij) { openBelofte(belofteBij.dataset.belofteBij); return; }
  const inVoorbereiding = g.target.closest("#voorbereiding [data-item]");
  if (inVoorbereiding) { openDetail(Number(inVoorbereiding.dataset.item)); return; }
  if (g.target.closest("#afvinken, #detail")) return;
  const item = g.target.closest("[data-item]");
  if (item) openDetail(Number(item.dataset.item));
});

el("maand").addEventListener("click", (g) => {
  const dag = g.target.closest("[data-dag]");
  if (!dag) return;
  stand.gekozenDag = dag.dataset.dag;
  toonKalender();
});

el("vorige").addEventListener("click", () => {
  stand.maand = new Date(stand.maand.getFullYear(), stand.maand.getMonth() - 1, 1);
  toonKalender();
});
el("volgende").addEventListener("click", () => {
  stand.maand = new Date(stand.maand.getFullYear(), stand.maand.getMonth() + 1, 1);
  toonKalender();
});

el("afvinken").addEventListener("click", () => afvinken(Number(el("afvinken").dataset.item)));
el("antwoordformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarAntwoord(Number(el("antwoordformulier").dataset.item));
});
el("voorbereiding").addEventListener("submit", async (g) => {
  const vak = g.target.closest("[data-vraag-bij]");
  if (!vak) return;
  g.preventDefault();
  const veld = vak.querySelector("input");
  const afspraak = stand.items[Number(el("afvinken").dataset.item)];
  vak.querySelector("button").disabled = true;
  const gelukt = await schrijfVraag({ bestand: vak.dataset.vraagBij, tekst: veld.value });
  vak.querySelector("button").disabled = false;
  if (!gelukt) return;
  veld.value = "";
  // De afspraak opnieuw openen, zodat de nieuwe vraag in de voorbereiding staat.
  if (afspraak) openDetail(stand.items.findIndex((i) => i.pad === afspraak.pad && i.eersteRegel === afspraak.eersteRegel));
});
el("koppelen").addEventListener("click", (g) => {
  if (g.target.closest("[data-nieuwe-persoon]")) { openPersoon("", Number(el("koppelen").dataset.item)); return; }
  const knop = g.target.closest("[data-koppel-naam]");
  if (knop) bewaarKoppeling(Number(el("koppelen").dataset.item), knop.dataset.koppelNaam, knop.dataset.koppelBestand);
});
el("nabellen").addEventListener("click", () => nabellen(Number(el("nabellen").dataset.item)));
el("naar-agenda").addEventListener("click", () => afspraakNaarAgenda(Number(el("naar-agenda").dataset.item)));
el("alle-naar-agenda").addEventListener("click", alleAfsprakenNaarAgenda);
el("notitieformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarNotitie(Number(el("notitieknop").dataset.item));
});
el("melding").addEventListener("click", (g) => {
  if (g.target.id === "ongedaan") draaiTerug();
});

el("nieuwe-taak").addEventListener("click", () => openNieuw());
el("snelveld").addEventListener("input", () => { toonSnel(); toonSuggesties(); });
el("snelveld").addEventListener("click", toonSuggesties);
el("snelveld").addEventListener("keyup", (g) => { if (g.key.startsWith("Arrow")) toonSuggesties(); });
el("snel-namen").addEventListener("mousedown", (g) => g.preventDefault());
el("snel-namen").addEventListener("click", (g) => {
  const knop = g.target.closest("[data-naam]");
  if (knop) kiesNaam(knop.dataset.naam);
});
el("snel-voorbeeld").addEventListener("click", (g) => {
  const knop = g.target.closest("[data-snel-als]");
  if (knop) snelAls(knop.dataset.snelAls);
});
el("nieuw-waar").addEventListener("change", toonCategorieKeuze);
el("snelformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarSnel();
});
el("nieuwe-belofte").addEventListener("click", () => openBelofte());
el("nieuwe-persoon").addEventListener("click", () => openPersoon());
el("persoon-sluiten").addEventListener("click", sluitPersoon);
el("persoon-naam").addEventListener("input", toonPersoonBestand);
el("persoon-formulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarPersoon();
});
el("nieuwe-afspraak").addEventListener("click", () => openAfspraak(stand.gekozenDag));
el("afspraak-sluiten").addEventListener("click", sluitAfspraak);
el("afspraak-formulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarAfspraak();
});
el("belofte-sluiten").addEventListener("click", sluitBelofte);
el("belofte-persoon").addEventListener("change", toonWieBelooft);
el("belofte-formulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarBelofte();
});
el("verplaats-snel").addEventListener("click", (g) => {
  const knop = g.target.closest("[data-verplaats-naar]");
  if (!knop) return;
  el("verplaats-datum").value = knop.dataset.verplaatsNaar;
  el("verplaats-reden").focus();
});
el("verplaatsformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarVerplaatsing(Number(el("verplaatsformulier").dataset.item));
});
el("notitielijst").addEventListener("click", (g) => {
  const bewerk = g.target.closest("[data-notitie-bewerk]");
  if (bewerk) { toonNotitieBewerken(Number(bewerk.dataset.notitieBewerk)); return; }
  const weg = g.target.closest("[data-notitie-weg]");
  if (weg) { toonNotitieBewerken(Number(weg.dataset.notitieWeg), true); return; }
  if (g.target.closest("[data-notitie-annuleer]")) {
    const li = g.target.closest("li");
    li.querySelector("form").remove();
    li.querySelector(".notitie-tekst").hidden = false;
  }
});
el("notitielijst").addEventListener("submit", (g) => {
  g.preventDefault();
  const vak = g.target.closest("form");
  const bewaar = vak.dataset.weg ? bewaarNotitieWeg : bewaarNotitieBewerking;
  bewaar(Number(vak.dataset.notitie), vak.querySelector("textarea").value, vak.querySelector("[type=submit]"));
});
el("bewerkformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarBewerking(Number(el("bewerkformulier").dataset.item));
});
el("verwijderformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarVerwijdering(Number(el("verwijderformulier").dataset.item));
});
el("wachtformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarWacht(Number(el("wachtformulier").dataset.item), el("wachtveld").value);
});
el("wacht-weg").addEventListener("click", () => bewaarWacht(Number(el("wachtformulier").dataset.item), ""));
el("nieuw-sluiten").addEventListener("click", sluitNieuw);
el("nieuw-formulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarNieuweTaak();
});

el("werklijst").addEventListener("toggle", (g) => {
  const titel = g.target.dataset && g.target.dataset.sectie;
  if (!titel) return;
  if (g.target.open) stand.werklijstOpen.add(titel);
  else stand.werklijstOpen.delete(titel);
}, true);

el("detail-sluiten").addEventListener("click", sluitDetail);
el("sluier").addEventListener("click", () => {
  sluitDetail();
  sluitNieuw();
  sluitBelofte();
  sluitAfspraak();
  sluitGedachte();
  sluitTerugblik();
  sluitPersoon();
});
document.addEventListener("keydown", (g) => {
  if (g.key !== "Escape") return;
  sluitDetail();
  sluitNieuw();
  sluitBelofte();
  sluitAfspraak();
  sluitGedachte();
  sluitTerugblik();
  sluitPersoon();
});
el("terugblik-open").addEventListener("click", openTerugblik);
el("na-afspraak").addEventListener("click", (g) => {
  const knop = g.target.closest("[data-na]");
  if (knop) naAfspraakActie(Number(knop.dataset.na), knop.dataset.actie, knop.dataset.bestand);
});
el("twijfels").addEventListener("click", (g) => {
  const knop = g.target.closest("[data-twijfel]");
  if (!knop) return;
  if (knop.dataset.actie === "laat") {
    const t = (stand.twijfels || [])[Number(knop.dataset.twijfel)];
    if (t) haalTwijfelRegelWeg(leesSleutel(), t.regel).catch((fout) => meld(fout.message, true));
    return;
  }
  losTwijfelOp(Number(knop.dataset.twijfel), knop.dataset.actie, knop.dataset.bestand);
});
el("terugblik-sluiten").addEventListener("click", sluitTerugblik);
el("terugblik-inhoud").addEventListener("toggle", (g) => {
  if (g.target.open && g.target.dataset.terugblik) toonTerugblikSoort(g.target.dataset.terugblik);
}, true);
el("gedachte-open").addEventListener("click", openGedachte);
el("wachtrij").addEventListener("click", (g) => {
  if (g.target.closest("[data-wachtrij-nu]")) { verwerkWachtrij(); return; }
  const weg = g.target.closest("[data-wachtrij-weg]");
  if (weg) {
    const rij = leesWachtrij();
    bewaarWachtrij(rij.filter((o) => o.id !== weg.dataset.wachtrijWeg));
    toonMetWachtrij(rij.filter((o) => o.id === weg.dataset.wachtrijWeg).map((o) => o.pad));
    if (stand.geladen) toon();
    toonWachtrij();
  }
});
window.addEventListener("online", () => {
  // Stond de kopie er, dan eerst vers lezen; laad() schrijft daarna weg wat wacht.
  if (stand.uitKopie) laad(); else verwerkWachtrij();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (stand.uitKopie && navigator.onLine !== false) laad(); else verwerkWachtrij();
});
el("zoek-open").addEventListener("click", () => {
  laadSessies();
  if (location.hash !== "#zoeken") location.hash = "#zoeken";
  setTimeout(() => el("zoekveld").focus(), 0);
});
el("zoekformulier").addEventListener("submit", (g) => {
  g.preventDefault();
  el("zoekveld").blur();
});
el("zoekveld").addEventListener("input", () => {
  stand.zoek = el("zoekveld").value;
  toonZoeken();
});
el("gedachte-sluiten").addEventListener("click", sluitGedachte);
el("gedachten-lijst").addEventListener("click", (g) => {
  const bewerk = g.target.closest("[data-gedachte-bewerk]");
  if (bewerk) { toonGedachteBewerken(Number(bewerk.dataset.gedachteBewerk)); return; }
  const weg = g.target.closest("[data-gedachte-weg]");
  if (weg) { toonGedachteBewerken(Number(weg.dataset.gedachteWeg), true); return; }
  if (g.target.closest("[data-gedachte-annuleer]")) {
    const li = g.target.closest("li");
    li.querySelector("form").remove();
    li.querySelector(".gedachte-tekst").hidden = false;
  }
});
el("gedachten-lijst").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarGedachteBewerking(g.target.closest("form"));
});
el("gedachte-formulier").addEventListener("submit", (g) => {
  g.preventDefault();
  bewaarGedachte();
});

laad();

// De service worker bewaart de app zelf, zodat ze ook zonder bereik opent.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => { /* dan alleen met bereik */ });
}
