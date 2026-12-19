// Tests voor wat de app in de kluis schrijft. Geen bibliotheken, geen bouwstap:
//
//     node testen.js
//
// app.js draait hier zonder browser: de pagina en de opslag zijn nagebootst,
// en "vandaag" staat vast op zaterdag 19 december 2026, 10:00. De voorbeelden
// zijn verzonnen; er staan geen gegevens uit de kluis in deze repo.

const fs = require("fs");
const path = require("path");
const vm = require("vm");

// --- app.js laden ----------------------------------------------------------------------

// Een element dat alles slikt: elke eigenschap bestaat, elke methode werkt.
function nep() {
  const opgeslagen = {};
  const doel = function () { return nep(); };
  return new Proxy(doel, {
    get(_, sleutel) {
      if (sleutel in opgeslagen) return opgeslagen[sleutel];
      if (sleutel === Symbol.toPrimitive) return () => "";
      if (sleutel === "value" || sleutel === "textContent" || sleutel === "innerHTML") return "";
      return nep();
    },
    set(_, sleutel, waarde) { opgeslagen[sleutel] = waarde; return true; },
    apply() { return nep(); },
  });
}

const NU = new Date(2026, 11, 19, 10, 0);
class VasteDatum extends Date {
  constructor(...args) { if (args.length) super(...args); else super(NU.getTime()); }
  static now() { return NU.getTime(); }
}

const context = vm.createContext({
  Date: VasteDatum,
  document: nep(),
  window: nep(),
  location: { hash: "" },
  navigator: { onLine: true },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  CSS: { escape: (t) => t },
  fetch: () => Promise.reject(new Error("Geen netwerk in de tests.")),
  // Pauzes duren in de tests niet echt.
  setTimeout: (doe) => setImmediate(doe),
  console,
  TextEncoder,
  TextDecoder,
  btoa: (t) => Buffer.from(t, "binary").toString("base64"),
  atob: (t) => Buffer.from(t, "base64").toString("binary"),
});
vm.runInContext(fs.readFileSync(path.join(__dirname, "app.js"), "utf8"), context, { filename: "app.js" });
const app = (naam) => vm.runInContext(naam, context);

// --- een klein kader ---------------------------------------------------------------------

let geslaagd = 0;
const mislukt = [];

function test(naam, doe) {
  try {
    doe();
    geslaagd++;
  } catch (fout) {
    mislukt.push(`✗ ${naam}\n  ${fout.message.replace(/\n/g, "\n  ")}`);
  }
}

function gelijk(echt, verwacht, wat = "") {
  const a = typeof echt === "string" ? echt : JSON.stringify(echt);
  const b = typeof verwacht === "string" ? verwacht : JSON.stringify(verwacht);
  if (a !== b) throw new Error(`${wat ? `${wat}: ` : ""}verwacht\n${b}\nmaar kreeg\n${a}`);
}

// Een test die moet wachten, zoals op een nagebootste GitHub. Ze lopen na
// elkaar, na de gewone tests.
const latere = [];
function testWacht(naam, doe) {
  latere.push(async () => {
    try {
      await doe();
      geslaagd++;
    } catch (fout) {
      mislukt.push(`✗ ${naam}\n  ${fout.message.replace(/\n/g, "\n  ")}`);
    }
  });
}

async function gooitWacht(doe, stuk) {
  try { await doe(); } catch (fout) {
    if (!fout.message.includes(stuk)) throw new Error(`Verkeerde fout: ${fout.message}`);
    return;
  }
  throw new Error(`Er had een fout moeten komen met "${stuk}".`);
}

function gooit(doe, stuk) {
  try { doe(); } catch (fout) {
    if (!fout.message.includes(stuk)) throw new Error(`Verkeerde fout: ${fout.message}`);
    return;
  }
  throw new Error(`Er had een fout moeten komen met "${stuk}".`);
}

const regels = (...r) => r.join("\n");

// --- voorbeelden ---------------------------------------------------------------------------

const TAKEN = regels(
  "# Taken",
  "",
  "## Open",
  "",
  "- [ ] Leverancier bellen over de offerte. Zie [[notitie-x]] — 2026-12-10, eigen",
  "      zeggen, in gesprek.",
  "      Verplaatst naar 17/12 — 2026-12-15, eigen zeggen, in gesprek",
  "      [cat:: Paesmans] [due:: 2026-12-21]",
  "      - Notitie 2026-12-16 09:00, via de app: Voicemail",
  "      - Notitie 2026-12-17 11:30, via de app: Teruggebeld,",
  "        hij stuurt ze maandag",
  "- [ ] Printer nakijken — 2026-12-18, eigen zeggen, via de app [cat:: BNS] [due:: 2026-12-23]",
  "",
);
const LEVERANCIER = "- [ ] Leverancier bellen over de offerte. Zie [[notitie-x]] — 2026-12-10, eigen";
const PRINTER = "- [ ] Printer nakijken — 2026-12-18, eigen zeggen, via de app [cat:: BNS] [due:: 2026-12-23]";

const AGENDA = regels(
  "# Agenda",
  "",
  "## Wat eraan komt",
  "",
  "- [ ] Om 14u overleg in Mechelen met [[jan-peeters|Jan]] — 2026-12-17, eigen zeggen",
  "      [due:: 2026-12-22]",
  "- [ ] Levering van de switchen — 2026-12-17, eigen zeggen [due:: 2026-12-28]",
  "",
  "<!-- Op 2026-12-10 weggehaald, eigen zeggen, in gesprek: iets ouds. -->",
  "",
);
const OVERLEG = "- [ ] Om 14u overleg in Mechelen met [[jan-peeters|Jan]] — 2026-12-17, eigen zeggen";

const PERSOON = regels(
  "# Jan Peeters",
  "",
  "## Afspraken",
  "",
  "<!-- Uitleg uit het sjabloon. -->",
  "",
  "- [ ] Offerte sturen — 2026-12-10, eigen zeggen [door:: Jan]",
  "- [ ] Prijzen nakijken — 2026-12-12, eigen zeggen [due:: 2026-12-24]",
  "",
  "## Waarnemingen",
  "",
);
const OFFERTE = "- [ ] Offerte sturen — 2026-12-10, eigen zeggen [door:: Jan]";

const blok = (tekst, eerste) => {
  const r = tekst.split("\n");
  const i = r.indexOf(eerste);
  let j = i + 1;
  while (j < r.length && /^\s+\S/.test(r[j])) j++;
  return r.slice(i, j).join("\n");
};

// --- lezen ------------------------------------------------------------------------------------

test("leesLijst: tekst, herkomst, velden en notities", () => {
  const [t] = app("leesLijst")(TAKEN, "taak", new Set());
  gelijk(t.tekst, "Leverancier bellen over de offerte. Zie [[notitie-x]]");
  gelijk(t.categorie, "Paesmans");
  gelijk(t.termijn, "2026-12-21");
  gelijk(t.notities.map((n) => n.tekst), ["Voicemail", "Teruggebeld,\nhij stuurt ze maandag"]);
});

test("leesLijst: een commentaar in een blok is geen tekst", () => {
  const md = regels("- [ ] Iets [cat:: BNS] [due:: 2026-12-20]",
    "      <!-- Notitie 2026-12-16 09:00 weggehaald x, eigen zeggen, via de app: weg. Was: oud -->");
  const [t] = app("leesLijst")(md, "taak", new Set());
  gelijk(t.tekst, "Iets");
  gelijk(t.notities.length, 0);
});

test("telVerplaatsingen: notities uit de app en regels in de tekst", () => {
  const [t] = app("leesLijst")(TAKEN, "taak", new Set());
  gelijk(t.verplaatst, 1, "Verplaatst naar in de tekst");
  const zin = app("verplaatsZin")("2026-12-21", "2026-12-28", "Ziek");
  let r = app("verplaats")(TAKEN, LEVERANCIER, 5, "2026-12-28", "2026-12-19 10:00", zin);
  r = app("verplaats")(r.tekst, r.eersteRegel, r.regelnummer, "2027-01-04", "2026-12-19 10:05", app("verplaatsZin")("2026-12-28", "2027-01-04", "Nog ziek"));
  gelijk(app("leesLijst")(r.tekst, "taak", new Set())[0].verplaatst, 3);
  gelijk(app("telVerplaatsingen")("Uitgesteld naar 17/12. Verlengd naar het einde", []), 2);
});

// --- taken -----------------------------------------------------------------------------------

test("vinkAf en maakOngedaan: heen en terug", () => {
  const af = app("vinkAf")(TAKEN, PRINTER, 12, "2026-12-19");
  gelijk(af.eersteRegel, "- [x] Printer nakijken — 2026-12-18, eigen zeggen, via de app ✅ 2026-12-19 [cat:: BNS] [due:: 2026-12-23]");
  gelijk(app("maakOngedaan")(af.tekst, af.eersteRegel, af.regelnummer).tekst, TAKEN);
});

test("voegNotitieToe: letterlijk, lege regels vallen weg", () => {
  const r = app("voegNotitieToe")(TAKEN, PRINTER, 12, "2026-12-19 10:00", "Eerste\n\nTweede");
  gelijk(blok(r.tekst, PRINTER), regels(PRINTER,
    "      - Notitie 2026-12-19 10:00, via de app: Eerste",
    "        Tweede"));
});

test("zetWacht: erbij en weer weg", () => {
  const r = app("zetWacht")(TAKEN, PRINTER, 12, "Tom");
  gelijk(r.eersteRegel, "- [ ] Printer nakijken — 2026-12-18, eigen zeggen, via de app [wacht:: Tom] [cat:: BNS] [due:: 2026-12-23]");
  gelijk(app("zetWacht")(r.tekst, r.eersteRegel, 12, "").tekst, TAKEN);
});

test("voegTaakToe: na de laatste taak, boven een commentaar", () => {
  const md = regels("## Open", "", PRINTER, "", "<!-- Op x weggehaald -->", "");
  const r = app("voegTaakToe")(md, "Nieuw", "BNS", "2026-12-30", "2026-12-19");
  gelijk(r.tekst, regels("## Open", "", PRINTER,
    "- [ ] Nieuw — 2026-12-19, eigen zeggen, via de app [cat:: BNS] [due:: 2026-12-30]",
    "", "<!-- Op x weggehaald -->", ""));
  gelijk(r.regelnummer, 4);
});

test("verplaats: nieuwe [due:: ] en een notitie met de oude datum", () => {
  const zin = app("verplaatsZin")("2026-12-23", "2027-01-05", "Paul is ziek");
  const r = app("verplaats")(TAKEN, PRINTER, 12, "2027-01-05", "2026-12-19 10:00", zin);
  gelijk(blok(r.tekst, r.eersteRegel), regels(
    "- [ ] Printer nakijken — 2026-12-18, eigen zeggen, via de app [cat:: BNS] [due:: 2027-01-05]",
    "      - Notitie 2026-12-19 10:00, via de app: Verplaatst van woensdag 23/12 naar dinsdag 5/1/2027: Paul is ziek"));
  gooit(() => app("verplaats")(TAKEN, PRINTER, 12, "2027-01-05", "x", " "), "waarom");
});

test("bewerkTaak: alleen de tekst vóór de herkomst verandert", () => {
  const r = app("bewerkTaak")(TAKEN, LEVERANCIER, 5, "Leverancier mailen.", "", "2026-12-19 10:00", "Bewerkt: liever mail");
  gelijk(blok(r.tekst, r.eersteRegel), regels(
    "- [ ] Leverancier mailen. — 2026-12-10, eigen",
    "      zeggen, in gesprek.",
    "      Verplaatst naar 17/12 — 2026-12-15, eigen zeggen, in gesprek",
    "      [cat:: Paesmans] [due:: 2026-12-21]",
    "      - Notitie 2026-12-16 09:00, via de app: Voicemail",
    "      - Notitie 2026-12-17 11:30, via de app: Teruggebeld,",
    "        hij stuurt ze maandag",
    "      - Notitie 2026-12-19 10:00, via de app: Bewerkt: liever mail"));
});

test("bewerkTaak: alleen de categorie laat de regels staan", () => {
  const r = app("bewerkTaak")(TAKEN, PRINTER, 12, null, "Paesmans", "x", "Bewerkt: y");
  gelijk(r.eersteRegel, PRINTER.replace("BNS", "Paesmans"));
});

test("bewerkNotitie: de datum blijft, de oude tekst komt eronder", () => {
  let r = app("bewerkNotitie")(TAKEN, LEVERANCIER, 5, 1, "Hij stuurt ze dinsdag", "2026-12-19 10:00");
  r = app("bewerkNotitie")(r.tekst, r.eersteRegel, r.regelnummer, 1, "Hij stuurt ze woensdag", "2026-12-19 10:05");
  gelijk(blok(r.tekst, LEVERANCIER).split("\n").slice(5).join("\n"), regels(
    "      - Notitie 2026-12-17 11:30, via de app: Hij stuurt ze woensdag",
    "        (Bewerkt 2026-12-19 10:00. Was: Teruggebeld, / hij stuurt ze maandag)",
    "        (Bewerkt 2026-12-19 10:05. Was: Hij stuurt ze dinsdag)"));
  gelijk(app("leesLijst")(r.tekst, "taak", new Set())[0].notities[1].tekst.split("\n")[0], "Hij stuurt ze woensdag");
});

test("verwijderNotitie: een commentaar onderaan, en afvinken werkt nog", () => {
  const r = app("verwijderNotitie")(TAKEN, LEVERANCIER, 5, 0, "Niet nodig", "2026-12-19 10:00");
  const b = blok(r.tekst, LEVERANCIER).split("\n");
  gelijk(b[b.length - 1], "      <!-- Notitie 2026-12-16 09:00 weggehaald 2026-12-19 10:00, eigen zeggen, via de app: Niet nodig. Was: Voicemail -->");
  const af = app("vinkAf")(r.tekst, r.eersteRegel, r.regelnummer, "2026-12-19");
  gelijk(af.tekst.includes("✅ 2026-12-19 [cat:: Paesmans]"), true);
  gelijk(app("leesLijst")(r.tekst, "taak", new Set())[0].notities.length, 1);
});

test("verwijderVinkje: een taak gaat in een commentaar, ook met --> erin", () => {
  const md = regels("## Open", "", PRINTER, "      - Notitie 2026-12-18 09:00, via de app: a --> b", "");
  const uit = app("verwijderVinkje")(md, PRINTER, 3, "2026-12-19 10:00", "Dubbel", /^## Open\s*$/);
  gelijk(uit, regels("## Open", "",
    "<!-- Op 2026-12-19 10:00 weggehaald, eigen zeggen, via de app: Dubbel",
    "     Wat er stond:",
    `     ${PRINTER}`,
    "           - Notitie 2026-12-18 09:00, via de app: a ‑‑> b -->",
    ""));
});

test("verplaatsKeuzes: vanaf vandaag", () => {
  gelijk(app("verplaatsKeuzes")().map(([, d]) => d), ["2026-12-20", "2026-12-21", "2026-12-26", "2027-01-02"]);
});

test("zetTerug: alleen als het bestand niet veranderde", () => {
  const vorige = { pad: "taken.md", voor: "oud", na: "nieuw" };
  gelijk(app("zetTerug")("nieuw", vorige), "oud");
  gooit(() => app("zetTerug")("nieuw en meer", vorige), "veranderde intussen");
});

// --- afspraken -------------------------------------------------------------------------------

test("voegAfspraakToe: na de laatste afspraak, boven de commentaren", () => {
  const uit = app("voegAfspraakToe")(AGENDA, ["- [ ] Nieuw [due:: 2026-12-30]"]);
  gelijk(uit.split("\n").slice(6, 10), ["- [ ] Levering van de switchen — 2026-12-17, eigen zeggen [due:: 2026-12-28]",
    "- [ ] Nieuw [due:: 2026-12-30]", "", "<!-- Op 2026-12-10 weggehaald, eigen zeggen, in gesprek: iets ouds. -->"]);
});

test("verwijderVinkje: een afspraak boven de oudere commentaren", () => {
  const uit = app("verwijderVinkje")(AGENDA, OVERLEG, 5, "2026-12-19 10:00", "Afgezegd", /^## Wat eraan komt\s*$/);
  gelijk(uit.split("\n").slice(4, 12), [
    "- [ ] Levering van de switchen — 2026-12-17, eigen zeggen [due:: 2026-12-28]",
    "",
    "<!-- Op 2026-12-19 10:00 weggehaald, eigen zeggen, via de app: Afgezegd",
    "     Wat er stond:",
    `     ${OVERLEG}`,
    "           [due:: 2026-12-22] -->",
    "",
    "<!-- Op 2026-12-10 weggehaald, eigen zeggen, in gesprek: iets ouds. -->"]);
});

// --- beloftes --------------------------------------------------------------------------------

test("leesBeloftes: met regelnummers in het hele bestand", () => {
  const b = app("leesBeloftes")(PERSOON, "jan-peeters", new Set(["jan-peeters"]));
  gelijk(b.map((i) => [i.regelnummer, i.door, i.termijn]), [[7, "Jan", null], [8, null, "2026-12-24"]]);
});

test("voegBelofteToe: na de laatste belofte", () => {
  const uit = app("voegBelofteToe")(PERSOON, ["- [ ] Nieuw"]);
  gelijk(uit.split("\n").slice(6, 10), [OFFERTE, "- [ ] Prijzen nakijken — 2026-12-12, eigen zeggen [due:: 2026-12-24]", "- [ ] Nieuw", ""]);
});

test("bewerkTaak bij een belofte: [door:: ] weg en weer erbij", () => {
  let r = app("bewerkTaak")(PERSOON, OFFERTE, 7, null, "", "x", "Bewerkt: ik", "");
  gelijk(r.eersteRegel, "- [ ] Offerte sturen — 2026-12-10, eigen zeggen");
  const prijzen = "- [ ] Prijzen nakijken — 2026-12-12, eigen zeggen [due:: 2026-12-24]";
  r = app("bewerkTaak")(PERSOON, prijzen, 8, null, "", "x", "Bewerkt: Jan", "Jan");
  gelijk(r.eersteRegel, "- [ ] Prijzen nakijken — 2026-12-12, eigen zeggen [door:: Jan] [due:: 2026-12-24]");
});

test("nabelTaak: link naar de persoon, de belofte letterlijk, morgen", () => {
  app("stand").personen = new Map([["jan-peeters", { titel: "Jan Peeters", voornaam: "Jan", aliassen: [] }]]);
  const [b] = app("leesBeloftes")(PERSOON, "jan-peeters", new Set(["jan-peeters"]));
  gelijk(app("nabelTaak")(b), { tekst: "[[jan-peeters|Jan]] aanspreken over de belofte: Offerte sturen", categorie: "",
    termijn: "2026-12-20", wacht: "" });
});

test("verplaats: een belofte zonder einddatum krijgt er een", () => {
  const r = app("verplaats")(PERSOON, OFFERTE, 7, "2026-12-23", "x",
    app("verplaatsZin")(null, "2026-12-23", "Voor kerst"));
  gelijk(blok(r.tekst, r.eersteRegel), regels(`${OFFERTE} [due:: 2026-12-23]`,
    "      - Notitie x, via de app: Einddatum woensdag 23/12: Voor kerst"));
});

// --- gedachten -------------------------------------------------------------------------------

const GEDACHTEN = regels("# Gedachten uit de app", "", "Uitleg.", "",
  "## 2026-12-19 08:00", "", "Ik moet Janik bellen", "over de switchen", "",
  "## 2026-12-19 09:00", "", "Tweede", "");

test("bewerkGedachte en verwijderGedachte", () => {
  let t = app("bewerkGedachte")(GEDACHTEN, 0, "2026-12-19 08:00", "Ik moet Bram bellen", "Verkeerd verstaan", "2026-12-19 10:00");
  gelijk(app("leesGedachten")(t).map((g) => [g.tekst, g.geschiedenis.length]), [["Ik moet Bram bellen", 1], ["Tweede", 0]]);
  t = app("verwijderGedachte")(t, 0, "2026-12-19 08:00", "Al gedaan", "2026-12-19 10:05");
  gelijk(app("leesGedachten")(t).map((g) => g.moment), ["2026-12-19 09:00"]);
  gelijk(t.split("\n").slice(4, 6), [
    "<!-- Gedachte van 2026-12-19 08:00 weggehaald 2026-12-19 10:05, eigen zeggen, via de app: Al gedaan. Was: Ik moet Bram bellen -->",
    "<!-- Bewerkt 2026-12-19 10:00, eigen zeggen, via de app: Verkeerd verstaan. Was: Ik moet Janik bellen / over de switchen -->"]);
  gooit(() => app("bewerkGedachte")(t, 0, "2026-12-19 08:00", "x", "y", "z"), "niet meer zo");
});

// --- snel invoeren ---------------------------------------------------------------------------

test("leesSnel: categorie, wacht en datum op het einde", () => {
  gelijk(app("leesSnel")("Paul bellen over de printers #bns @Tom ma"),
    { tekst: "Paul bellen over de printers", categorie: "BNS", termijn: "2026-12-21", wacht: "Tom", waar: "" });
  gelijk(app("leesSnel")("Iets tegen volgende week #p").termijn, "2026-12-21");
  gelijk(app("leesSnel")("Iets 5/1").termijn, "2027-01-05");
});

test("leesSnelSoort: belofte, belofte van en afspraak", () => {
  app("stand").personen = new Map([
    ["jan-peeters", { titel: "Jan Peeters", voornaam: "Jan", aliassen: [] }],
    ["tom-a", { titel: "Tom A", voornaam: "Tom", aliassen: [] }],
    ["tom-b", { titel: "Tom B", voornaam: "Tom", aliassen: [] }],
  ]);
  const zonder = (t) => ({ soort: t.soort, vanAnder: t.vanAnder, tekst: t.tekst, termijn: t.termijn, bestand: t.bestand });
  gelijk(zonder(app("leesSnelSoort")("belofte @Jan offerte sturen vr")),
    { soort: "belofte", vanAnder: false, tekst: "offerte sturen", termijn: "2026-12-25", bestand: "jan-peeters" });
  gelijk(zonder(app("leesSnelSoort")("Belofte van @Jan prijzen doorsturen")),
    { soort: "belofte", vanAnder: true, tekst: "prijzen doorsturen", termijn: "", bestand: "jan-peeters" });
  gelijk(zonder(app("leesSnelSoort")("afspraak om 10u ter plaatse @Jan op 21/12")),
    { soort: "afspraak", vanAnder: false, tekst: "om 10u ter plaatse", termijn: "2026-12-21", bestand: "jan-peeters" });
  gelijk(app("leesSnelSoort")("belofte @Tom iets").bestand, null, "twee keer Tom");
  gelijk(app("leesSnelSoort")("belofte @Tom-B iets").bestand, "tom-b");
  gelijk(app("leesSnelSoort")("beloftes nakijken #p morgen").soort, "taak");
});

test("zoek: open, afgevinkt en weggehaald, zonder accenten", () => {
  const stand = app("stand");
  const taken = regels("## Open", "", PRINTER,
    "- [x] Café bellen ✅ 2026-12-18 — 2026-12-10, eigen zeggen [cat:: BNS] [due:: 2026-12-19]",
    "      - Notitie 2026-12-17 09:00, via de app: printer stuk",
    "", "<!-- Op 2026-12-19 10:00 weggehaald, eigen zeggen, via de app: Dubbel",
    "     Wat er stond:", "     - [ ] Printer bestellen [cat:: BNS] [due:: 2026-12-20] -->", "");
  stand.mensen = new Set();
  stand.bronnen = new Map([["taken.md", taken]]);
  stand.items = app("leesLijst")(taken, "taak", stand.mensen);
  const r = app("zoek")("PRINTER");
  gelijk(r.map((t) => [t.staat, t.soort]), [["open", "taak"], ["af", "taak"], ["weg", "taak"]]);
  gelijk(r[0].item, 0);
  gelijk(app("zoek")("cafe").length, 1);
  gelijk(app("zoek")("printer dubbel").length, 1);
  gelijk(r[2].titel, "Printer bestellen");
  gelijk(app("titelVanWeggehaald")("Op 2026-12-10 weggehaald, eigen zeggen, in gesprek: de mail aan Kris (verstuurd)."),
    "de mail aan Kris (verstuurd)");
  gelijk(app("titelVanWeggehaald")("Notitie 2026-12-16 09:00 weggehaald x, eigen zeggen, via de app: weg. Was: Voicemail"), "Voicemail");
  gelijk(app("zoekFragment")("Eén café, nog een Café", "cafe"), "Eén <mark>café</mark>, nog een <mark>Café</mark>");
});

test("uurUitTekst: om 14u, 10u30, 14:30, van 10 tot 12 uur, geen uur", () => {
  const u = (t) => JSON.stringify(app("uurUitTekst")(t));
  gelijk(u("Om 14u overleg"), JSON.stringify({ van: [14, 0], tot: null }));
  gelijk(u("om 10u30 bij BNS"), JSON.stringify({ van: [10, 30], tot: null }));
  gelijk(u("Overleg 14:30 in Mechelen"), JSON.stringify({ van: [14, 30], tot: null }));
  gelijk(u("van 10 tot 12 uur in Mechelen"), JSON.stringify({ van: [10, 0], tot: [12, 0] }));
  gelijk(u("9u-11u30 training"), JSON.stringify({ van: [9, 0], tot: [11, 30] }));
  gelijk(u("[[jan|Jan]] ter plaatse, voormiddag"), "null");
  gelijk(u("Start op 1 maart, 2027"), "null");
  gelijk(u("om 9 uur"), JSON.stringify({ van: [9, 0], tot: null }));
  gelijk(u("14.30u vergadering"), JSON.stringify({ van: [14, 30], tot: null }));
  gelijk(u("10:00-11:00 call"), JSON.stringify({ van: [10, 0], tot: [11, 0] }));
  gelijk(u("Kosten 2026 en 21/12, 3 dagen"), "null");
});

test("maakIcs: met uur, hele dag, tekens en lange regels", () => {
  const nu = new Date(Date.UTC(2026, 11, 19, 9, 0, 0));
  const met = { pad: "agenda.md", eersteRegel: "- [ ] a", termijn: "2026-12-22", onderwerp: "Om 14u overleg; met Jan, in Mechelen",
    tekst: "Om 14u overleg; met [[jan-peeters|Jan]], in Mechelen", herkomst: "2026-12-17, eigen zeggen" };
  const zonder = { pad: "agenda.md", eersteRegel: "- [ ] b", termijn: "2026-12-31", onderwerp: "Levering",
    tekst: "Levering " + "heel lang ".repeat(12), herkomst: "" };
  const ics = app("maakIcs")([met, zonder], nu);
  const r = ics.split("\r\n");
  gelijk(r[0], "BEGIN:VCALENDAR");
  gelijk(r.includes("DTSTART;TZID=Europe/Brussels:20261222T140000"), true, "begin");
  gelijk(r.includes("DTEND;TZID=Europe/Brussels:20261222T150000"), true, "einde na een uur");
  gelijk(r.includes("SUMMARY:Om 14u overleg\\; met Jan\\, in Mechelen"), true, "tekens");
  gelijk(r.includes("DTSTART;VALUE=DATE:20261231") && r.includes("DTEND;VALUE=DATE:20270101"), true, "hele dag");
  gelijk(r.every((l) => Buffer.byteLength(l) <= 75), true, "regels hoogstens 75 bytes");
  gelijk(r.some((l) => l.startsWith(" ")), true, "lange regel gevouwen");
  gelijk(r.includes("TRIGGER:-PT15M") && r.includes("TRIGGER:PT8H"), true, "herinneringen");
  gelijk(ics.endsWith("END:VCALENDAR\r\n"), true);
});

test("soortVanBericht: elk bericht dat de app schrijft", () => {
  const s = app("soortVanBericht");
  gelijk(["Taak afgevinkt via de app", "Afvinken via de app ongedaan gemaakt", "Ongedaan gemaakt via de app: Taak bewerkt via de app",
    "Belofte toegevoegd via de app", "Afspraak verplaatst via de app", "Notitie bij een belofte bewerkt via de app",
    "Notitie bij een taak verwijderd via de app", "Notitie bij een afspraak via de app", "Taak wacht op een ander, via de app",
    "Gedachte in de inbox via de app", "Gedachte verwijderd via de app", "Sessie: werklijst bijgewerkt"].map(s),
  ["afgevinkt", "ongedaan", "ongedaan", "toegevoegd", "verplaatst", "bewerkt", "verwijderd", "notitie", "wacht",
    "gedachte", "verwijderd", null]);
});

test("regelsUitPatch: alleen wat erbij kwam, leesbaar", () => {
  const patch = regels("@@ -3,2 +3,3 @@", " - [ ] Iets [due:: 2026-12-20]",
    "-- [ ] Printer — 2026-12-18 [cat:: BNS] [due:: 2026-12-23]",
    "+- [x] Printer — 2026-12-18 ✅ 2026-12-19 [cat:: BNS] [due:: 2026-12-23]",
    "+      - Notitie 2026-12-19 10:00, via de app: Verplaatst van maandag 21/12 naar dinsdag 22/12: ziek");
  gelijk(app("regelsUitPatch")(patch, "afgevinkt"), ["Printer — 2026-12-18 ✅ 2026-12-19"]);
  gelijk(app("regelsUitPatch")(patch, "verplaatst"), ["Printer → Verplaatst van maandag 21/12 naar dinsdag 22/12: ziek"]);
  const ver = regels("@@ -9,2 +9,3 @@", "       regel drie", "       [cat:: BNS] [due:: 2026-12-23]",
    "+      - Notitie 2026-12-19 10:00, via de app: Verplaatst van a naar b: ziek");
  const na = regels("x", "", "", "", "- [ ] Lange taak — 2026-12-10", "       regel twee", "       regel", "       regel",
    "       regel drie", "       [cat:: BNS] [due:: 2026-12-23]", "      - Notitie 2026-12-19 10:00, via de app: Verplaatst van a naar b: ziek");
  gelijk(app("regelsUitPatch")(ver, "verplaatst"), ["Verplaatst van a naar b: ziek"]);
  gelijk(app("regelsUitPatch")(ver, "verplaatst", na), ["Lange taak → Verplaatst van a naar b: ziek"]);
  gelijk(app("regelsUitPatch")("+<!-- Op x weggehaald, eigen zeggen, via de app: dubbel", "verwijderd"),
    ["Op x weggehaald, eigen zeggen, via de app: dubbel"]);
});

test("WACHT_BEWERKINGEN: dezelfde wijziging als meteen schrijven", () => {
  const w = app("WACHT_BEWERKINGEN");
  gelijk(w.taak(TAKEN, { tekst: "Nieuw", categorie: "BNS", termijn: "2026-12-30", datum: "2026-12-19", wacht: "" }),
    app("voegTaakToe")(TAKEN, "Nieuw", "BNS", "2026-12-30", "2026-12-19").tekst);
  const v = { eersteRegel: PRINTER, regelnummer: 12, datum: "2026-12-30", moment: "2026-12-19 08:00", notitie: "Verplaatst van a naar b: ziek" };
  gelijk(w.verplaats(TAKEN, v), app("verplaats")(TAKEN, PRINTER, 12, "2026-12-30", "2026-12-19 08:00", "Verplaatst van a naar b: ziek").tekst);
  // Intussen kwam er een taak bovenaan: de taak wordt op haar eerste regel teruggevonden.
  const later = TAKEN.replace("## Open\n\n", "## Open\n\n- [ ] Iets ertussen [cat:: BNS] [due:: 2026-12-24]\n");
  gelijk(w.notitie(later, { eersteRegel: PRINTER, regelnummer: 12, moment: "2026-12-19 08:00", tekst: "Offline geschreven" })
    .includes(`${PRINTER}\n      - Notitie 2026-12-19 08:00, via de app: Offline geschreven`), true);
});

test("zoek: ook in sessies, na de rest, nieuwste eerst", () => {
  const stand = app("stand");
  stand.bronnen = new Map([["taken.md", regels("## Open", "", PRINTER, "")]]);
  stand.items = app("leesLijst")(stand.bronnen.get("taken.md"), "taak", new Set());
  stand.sessies = [
    ["sessies/2026-12-10-printers.md", "---\ndossier: \"x\"\n---\n# Printers in Mechelen\n\nDe printer is vervangen."],
    ["sessies/2026-12-15-andere.md", "# Iets anders\n\nOok over de printer."],
    ["sessies/2026-12-16-niets.md", "# Niets\n\nGeen treffer."],
  ];
  const r = app("zoek")("printer");
  gelijk(r.map((t) => [t.staat, t.titel]), [["open", "Printer nakijken"], ["sessie", "Iets anders"], ["sessie", "Printers in Mechelen"]]);
  gelijk(app("zoek")("dossier").length, 0, "het voorwerk telt niet");
  stand.sessies = null;
});

test("vragen: toevoegen, lezen, beantwoorden", () => {
  // Nog geen "## Vragen": vlak voor "## Waarnemingen".
  let md = app("voegVraagToe")(PERSOON, ["- [ ] Komt de levering vrijdag? — 2026-12-19, eigen zeggen, via de app"]);
  gelijk(md.split("\n").slice(9, 13), ["## Vragen", "", "- [ ] Komt de levering vrijdag? — 2026-12-19, eigen zeggen, via de app", ""]);
  md = app("voegVraagToe")(md, ["- [ ] Tweede?"]);
  const vragen = app("leesVragen")(md, "jan-peeters", new Set(["jan-peeters"]));
  gelijk(vragen.map((v) => [v.bron, v.tekst, v.regelnummer]), [["vraag", "Komt de levering vrijdag?", 12], ["vraag", "Tweede?", 13]]);
  gelijk(app("leesBeloftes")(md, "jan-peeters", new Set()).length, 2, "beloftes blijven apart");
  const r = app("beantwoordVraag")(md, vragen[0].eersteRegel, 12, "2026-12-19 10:00", "Ja, allebei", "2026-12-19");
  gelijk(r.tekst.split("\n").slice(11, 14), [
    "- [x] Komt de levering vrijdag? — 2026-12-19, eigen zeggen, via de app ✅ 2026-12-19",
    "      - Notitie 2026-12-19 10:00, via de app: Antwoord: Ja, allebei",
    "- [ ] Tweede?"]);
  gelijk(app("leesVragen")(r.tekst, "jan-peeters", new Set()).length, 1, "beantwoord valt weg");
  // Zonder "## Waarnemingen": onderaan.
  gelijk(app("voegVraagToe")("# X\n", ["- [ ] Vraag"]), "# X\n\n## Vragen\n\n- [ ] Vraag\n");
});

test("leesSnelSoort: vraag @Jan, de datum blijft in de vraag", () => {
  app("stand").personen = new Map([["jan-peeters", { titel: "Jan Peeters", voornaam: "Jan", aliassen: [] }]]);
  const t = app("leesSnelSoort")("vraag @Jan komt de levering morgen #bns");
  gelijk([t.soort, t.tekst, t.bestand], ["vraag", "komt de levering morgen #bns", "jan-peeters"]);
  gelijk(app("leesSnelSoort")("Vraag aan @Jan iets").tekst, "iets");
});

test("koppelNamen: volledige naam, alias, unieke voornaam; niet in een link, niet dubbel", () => {
  app("stand").personen = new Map([
    ["bram-claes", { titel: "Bram Claes", voornaam: "Bram", aliassen: [] }],
    ["tom-a", { titel: "Tom Alfa", voornaam: "Tom", aliassen: [] }],
    ["tom-b", { titel: "Tom Beta", voornaam: "Tom", aliassen: ["Tommy"] }],
    ["eva-c", { titel: "Eva Cee", voornaam: "Eva", aliassen: [] }],
  ]);
  const k = (t) => app("koppelNamen")(t).tekst;
  gelijk(k("Om 10u met Bram en Tom in Mechelen"), "Om 10u met [[bram-claes|Bram]] en Tom in Mechelen", "Tom komt twee keer voor");
  gelijk(k("Overleg met Tom Beta en Tommy"), "Overleg met [[tom-b|Tom Beta]] en Tommy", "één keer per persoon");
  gelijk(k("Bram Claes ter plaatse"), "[[bram-claes|Bram Claes]] ter plaatse");
  gelijk(k("[[bram-claes|Bram]] en Bram"), "[[bram-claes|Bram]] en Bram", "al gelinkt");
  gelijk(k("evaluatie en Evaline, geen Eva-mail"), "evaluatie en Evaline, geen Eva-mail", "geen deel van een woord");
  gelijk(k("Gesprek met Eva."), "Gesprek met [[eva-c|Eva]].");
});

test("koppelInBlok: in een bestaande afspraak, ook op een tweede regel", () => {
  const md = regels("## Wat eraan komt", "", "- [ ] Overleg in Mechelen, voormiddag, met", "      Bram — 2026-12-17, eigen zeggen [due:: 2026-12-22]", "");
  const r = app("koppelInBlok")(md, "- [ ] Overleg in Mechelen, voormiddag, met", 3, "Bram", "bram-claes");
  gelijk(r.tekst.split("\n")[3], "      [[bram-claes|Bram]] — 2026-12-17, eigen zeggen [due:: 2026-12-22]");
  gooit(() => app("koppelInBlok")(r.tekst, r.eersteRegel, 3, "Bram", "bram-claes"), "staat niet meer zo");
});

test("voegMeldingToe: nieuw bestand, dan aanvullen onder Na te kijken", () => {
  const regel = app("meldingRegel")("2026-12-19 10:15", "taak", "taken.md", "[[jan-peeters|Jan]] bellen over\n de offerte");
  gelijk(regel, "- 2026-12-19 10:15 · taak · taken.md · Jan bellen over de offerte");
  let md = app("voegMeldingToe")("", regel);
  gelijk(md.startsWith("# Nieuw uit de app"), true);
  gelijk(md.endsWith("## Na te kijken\n\n" + regel + "\n"), true);
  md = app("voegMeldingToe")(md, "- tweede");
  gelijk(md.endsWith(regel + "\n- tweede\n"), true);
  // Staat er na "Na te kijken" nog een andere sectie, dan komt de regel ervoor.
  const met = "# X\n\n## Na te kijken\n\n- een\n\n## Twijfels\n\n- iets\n";
  gelijk(app("voegMeldingToe")(met, "- twee"), "# X\n\n## Na te kijken\n\n- een\n- twee\n\n## Twijfels\n\n- iets\n");
});

test("nieuwePersoon: uit het sjabloon, met naam, datum, bedrijf en herkomst", () => {
  const sjabloon = regels("---", "aliases:", "soort: persoon", "bedrijf:", "rol:", "laatst_bijgewerkt: {{date:YYYY-MM-DD}}", "---",
    "", "# {{title}}", "", "<!-- Wie dit is. -->", "", "## Afspraken", "", "- [ ] ", "", "## Waarnemingen", "");
  const uit = app("nieuwePersoon")(sjabloon, { naam: " Eva  Peeters ", bedrijf: "BNS hybrIT", rol: "" }, "2026-12-19");
  gelijk(uit.split("\n").slice(0, 12), ["---", "aliases:", "soort: persoon", "bedrijf: BNS hybrIT", "rol:",
    "laatst_bijgewerkt: 2026-12-19", "---", "", "# Eva Peeters", "", "Aangemaakt in de app — 2026-12-19, eigen zeggen, via de app.", ""]);
  gelijk(app("leesPersoon")(uit, "eva-peeters").voornaam, "Eva");
  gelijk(app("persoonBestand")("Danek Van der Hauwaert"), "danek-van-der-hauwaert");
  gelijk(app("persoonBestand")("Michaël Vanzeir"), "michael-vanzeir");
});

test("leesTwijfels: vaste vorm en gewone zinnen; weghalen en terugvinden", () => {
  const md = regels("# Nieuw uit de app", "", "## Na te kijken", "", "## Twijfels", "",
    "- 2026-12-19 · dubbel · taken.md · Tom bellen over de offerte · Tom · tom-a, tom-b",
    "- 2026-12-19 · geen notitie · agenda.md · Overleg met Lies om 10u · Lies · ",
    "- Iets wat niet in een vakje past", "");
  const t = app("leesTwijfels")(md);
  gelijk(t.map((x) => [x.soort, x.naam, x.kandidaten]), [["dubbel", "Tom", ["tom-a", "tom-b"]], ["geen notitie", "Lies", []], ["anders", undefined, undefined]]);
  gelijk(app("haalTwijfelWeg")(md, t[1].regel).includes("Lies"), false);
  gooit(() => app("haalTwijfelWeg")(md, "- bestaat niet"), "staat er niet meer");
  const stand = app("stand");
  stand.items = app("leesLijst")(regels("- [ ] [[x|Tom]] bellen over de offerte, liefst voor kerst [cat:: BNS] [due:: 2026-12-22]"), "taak", new Set())
    .map((i) => ({ ...i, pad: "taken.md" }));
  gelijk(app("itemVanTwijfel")(t[0]), 0);
});

test("herhalende taken: volgende datum, afvinken en opnieuw, zetten met bewerken", () => {
  const p = app("plusHerhaling");
  gelijk([p("2026-12-18", "werkdag"), p("2026-01-31", "maand"), p("2026-11-30", "kwartaal"), p("2028-02-29", "jaar")],
    ["2026-12-21", "2026-02-28", "2027-02-28", "2029-02-28"]);
  gelijk(app("volgendeTermijn")("2026-12-01", "week"), "2026-12-22", "na vandaag (19/12)");
  const blok = "- [ ] Back-ups nakijken — 2026-12-01, eigen zeggen, via de app [elke:: week] [cat:: BNS] [due:: 2026-12-15]";
  const md = regels("## Open", "", blok, "");
  const [item] = app("leesLijst")(md, "taak", new Set());
  gelijk([item.tekst, item.elke], ["Back-ups nakijken", "week"]);
  const r = app("vinkAfEnHerhaal")(md, item, "2026-12-19");
  gelijk(r.tekst.split("\n").slice(2, 5), [
    "- [x] Back-ups nakijken — 2026-12-01, eigen zeggen, via de app [elke:: week] ✅ 2026-12-19 [cat:: BNS] [due:: 2026-12-15]",
    "- [ ] Back-ups nakijken — 2026-12-19, eigen zeggen, via de app [elke:: week] [cat:: BNS] [due:: 2026-12-22]", ""]);
  const b = app("bewerkTaak")(regels("## Open", "", PRINTER, ""), PRINTER, 3, null, "", "2026-12-19 10:00", "Bewerkt: x", undefined, "maand");
  gelijk(b.eersteRegel, PRINTER.replace("[cat::", "[elke:: maand] [cat::"));
  gelijk(app("bewerkTaak")(b.tekst, b.eersteRegel, 3, null, "", "x", "Bewerkt: y", undefined, "").eersteRegel, PRINTER);
});

test("gaatOverBns: BNS in de tekst, of iemand van BNS gelinkt", () => {
  const stand = app("stand");
  stand.personen = new Map([["jan-peeters", { titel: "Jan Peeters", voornaam: "Jan", aliassen: [], bedrijf: "BNS hybrIT" }],
    ["eva-c", { titel: "Eva Cee", voornaam: "Eva", aliassen: [], bedrijf: "Paesmans" }]]);
  const a = (tekst, bestanden = []) => ({ bron: "afspraak", tekst, herkomst: "", bestanden });
  gelijk([app("gaatOverBns")(a("Levering door BNS")), app("gaatOverBns")(a("Overleg", ["jan-peeters"])),
    app("gaatOverBns")(a("Overleg", ["eva-c"])), app("gaatOverBns")(a("Bnsx en ABNS"))], [true, true, false, false]);
  gelijk(app("leesPersoon")("---\nbedrijf: BNS hybrIT\n---\n# Jan Peeters\n", "jan-peeters").bedrijf, "BNS hybrIT");
});

test("isVoorbij: gisteren, vandaag na het uur, niet te lang geleden", () => {
  const a = (termijn, tekst = "Overleg", af = false) => ({ bron: "afspraak", termijn, tekst, af });
  const om = (u, m = 0) => new (vm.runInContext("Date", context))(2026, 11, 19, u, m);
  const v = app("isVoorbij");
  gelijk([v(a("2026-12-18"), om(10)), v(a("2026-12-10"), om(10)), v(a("2026-12-18", "x", true), om(10)), v(a("2026-12-20"), om(10))],
    [true, false, false, false]);
  gelijk([v(a("2026-12-19", "Om 14u overleg"), om(14, 30)), v(a("2026-12-19", "Om 14u overleg"), om(15)),
    v(a("2026-12-19", "van 9 tot 11 uur"), om(11)), v(a("2026-12-19", "voormiddag"), om(23))], [false, true, true, false]);
});

// --- wat zonder bereik wacht ----------------------------------------------------------------

// Een wachtrij in een nagebootste opslag, voor de duur van één test.
function metWachtrijOpslag(rij, doe) {
  const opslag = new Map([["overzicht.wachtrij", JSON.stringify(rij)]]);
  const oud = context.localStorage;
  context.localStorage = { getItem: (k) => opslag.get(k) ?? null, setItem: (k, v) => opslag.set(k, String(v)), removeItem: (k) => opslag.delete(k) };
  try { return doe(opslag); } finally { context.localStorage = oud; }
}

test("wachtrij: de WACHT_OPSLAG heet zoals de test denkt", () => {
  gelijk(app("WACHTRIJ_OPSLAG"), "overzicht.wachtrij");
});

test("vervangNa: wat wacht, staat in de lijsten met opToestel, de kluis zelf niet", () => {
  const stand = app("stand");
  stand.mensen = new Set(); stand.items = []; stand.echt = new Map(); stand.bronnen = new Map();
  const taak = { soort: "taak", pad: "taken.md", args: { tekst: "Kabel kopen", categorie: "Persoonlijk", termijn: "2026-12-22", datum: "2026-12-19", wacht: "", elke: "" } };
  const af = { soort: "afvinken", pad: "taken.md", args: { eersteRegel: PRINTER, regelnummer: 12, datum: "2026-12-19" } };
  const kapot = { soort: "afvinken", pad: "taken.md", args: { eersteRegel: "- [ ] Bestaat niet", regelnummer: 3, datum: "2026-12-19" } };
  const mislukt = { ...taak, args: { ...taak.args, tekst: "Mislukt" }, fout: "staat niet meer zo" };
  metWachtrijOpslag([taak, af, kapot, mislukt], () => {
    app("vervangNa")("taken.md", TAKEN);
    const items = stand.items.filter((i) => i.bron === "taak");
    gelijk(items.map((i) => [i.onderwerp.slice(0, 11), Boolean(i.af), Boolean(i.opToestel)]),
      [["Leverancier", false, false], ["Printer nak", true, true], ["Kabel kopen", false, true]]);
    gelijk(stand.echt.get("taken.md"), TAKEN, "echt blijft wat GitHub heeft");
    gelijk(stand.bronnen.get("taken.md").includes("Kabel kopen"), true, "zoeken vindt het wel");
  });
  metWachtrijOpslag([], () => {
    app("vervangNa")("taken.md", TAKEN);
    gelijk(stand.items.filter((i) => i.opToestel).length, 0, "weggeschreven of weggegooid: geen label meer");
  });
});

test("afvinken in de wachtrij: gewoon, en herhalend met de volgende", () => {
  const W = app("WACHT_BEWERKINGEN");
  const t = W.afvinken(TAKEN, { eersteRegel: PRINTER, regelnummer: 12, datum: "2026-12-19" });
  gelijk(t.split("\n")[11], PRINTER.replace("- [ ]", "- [x]").replace("[cat::", "✅ 2026-12-19 [cat::"));
  const afspraak = "- [ ] Om 14u overleg — 2026-12-17, eigen zeggen [due:: 2026-12-22]";
  gelijk(W.afvinken(regels("## Wat eraan komt", "", afspraak, ""), { eersteRegel: afspraak, regelnummer: 3, datum: "2026-12-19", zonderCategorie: true })
    .split("\n")[2], "- [x] Om 14u overleg — 2026-12-17, eigen zeggen ✅ 2026-12-19 [due:: 2026-12-22]");
  const stand = app("stand");
  stand.mensen = new Set();
  const md = TAKEN.replace("[cat:: BNS]", "[elke:: week] [cat:: BNS]");
  const item = app("leesLijst")(md, "taak", stand.mensen).find((i) => i.elke);
  const deel = JSON.parse(JSON.stringify({ eersteRegel: item.eersteRegel, regelnummer: item.regelnummer, elke: item.elke,
    termijn: item.termijn, tekst: item.tekst, categorie: item.categorie, wacht: item.wacht }));
  const h = W.herhalen(md, { item: deel, datum: "2026-12-19" });
  gelijk(h, app("vinkAfEnHerhaal")(md, item, "2026-12-19").tekst, "zelfde als met bereik");
  gelijk(h.includes("[due:: 2026-12-30]"), true);
});

// --- wanneer de sleutel vervalt ------------------------------------------------------------

test("sleutelWaarschuwing: vanaf een week vooraf, en daarna", () => {
  const w = app("sleutelWaarschuwing");
  gelijk([w(""), w("2026-12-27"), w("2026-12-26"), w("2026-12-20"), w("2026-12-19"), w("2026-12-01")], [
    "", "", "De sleutel op dit toestel vervalt over 7 dagen (za 26/12).",
    "De sleutel op dit toestel vervalt morgen (zo 20/12).", "De sleutel op dit toestel vervalt vandaag.",
    "De sleutel op dit toestel is vervallen op di 1/12."]);
});

testWacht("vervaldatum: uit de kop van GitHub, zelf ingevuld, en weg met de sleutel", async () => {
  gelijk([app("leesVervalKop")("2027-03-19 12:00:00 UTC"), app("leesVervalKop")(null), app("leesVervalKop")("onzin")], ["2027-03-19", "", ""]);
  const opslag = new Map();
  const oud = context.localStorage;
  context.localStorage = { getItem: (k) => opslag.get(k) ?? null, setItem: (k, v) => opslag.set(k, String(v)), removeItem: (k) => opslag.delete(k) };
  try {
    app("bewaarVervaldatum")("2027-01-31");
    gelijk(app("leesVervaldatum")(), "2027-01-31");
    app("bewaarVervaldatum")("");
    gelijk(app("leesVervaldatum")(), "", "leeg wist ze");
    const kop = (waarde) => ({ get: (naam) => (naam === "github-authentication-token-expiration" ? waarde : null) });
    context.fetch = async () => ({ ok: true, status: 200, headers: kop("2027-03-19 12:00:00 UTC") });
    await app("haal")("https://api.github.com/x", {});
    gelijk(app("leesVervaldatum")(), "2027-03-19", "de kop vult ze in");
    context.fetch = async () => ({ ok: true, status: 200, headers: kop(null) });
    await app("haal")("https://api.github.com/x", {});
    gelijk(app("leesVervaldatum")(), "2027-03-19", "zonder kop blijft ze");
    app("vergeetSleutel")();
    gelijk(app("leesVervaldatum")(), "");
  } finally {
    context.localStorage = oud;
  }
});

test("BEWERKINGEN: na de wachtrij (als JSON bewaard) hetzelfde als meteen", () => {
  const W = app("WACHT_BEWERKINGEN");
  const B = app("BEWERKINGEN");
  const blok = { eersteRegel: LEVERANCIER, regelnummer: 5 };
  const gevallen = {
    bewerk: { ...blok, tekst: "Leverancier mailen.", categorie: "", moment: "2026-12-19 10:00", notitie: "Bewerkt: liever mail", door: undefined, elke: undefined },
    verwijder: { ...blok, moment: "2026-12-19 10:00", opmerking: "Niet meer nodig", bron: "taak" },
    notitieWeg: { ...blok, notitie: 0, opmerking: "Dubbel", moment: "2026-12-19 10:00" },
    notitieBewerk: { ...blok, notitie: 1, tekst: "Teruggebeld", moment: "2026-12-19 10:00" },
    wachtOp: { ...blok, naam: "Jan" },
    koppel: { eersteRegel: PRINTER, regelnummer: 12, naam: "Printer", bestand: "printer-x" },
  };
  for (const [soort, args] of Object.entries(gevallen)) {
    const meteen = B[soort](TAKEN, args).tekst;
    const later = W[soort](TAKEN, JSON.parse(JSON.stringify(args)));
    gelijk(later, meteen, soort);
    gelijk(meteen !== TAKEN, true, `${soort} verandert iets`);
  }
  gelijk(B.verwijder(TAKEN, gevallen.verwijder).tekst.includes("weggehaald, eigen zeggen, via de app: Niet meer nodig"), true);
  const vraag = "- [ ] Komt de levering vrijdag? — 2026-12-19, eigen zeggen, via de app";
  const md = regels("# Jan", "", "## Vragen", "", vraag, "");
  const a = { eersteRegel: vraag, regelnummer: 5, moment: "2026-12-19 10:00", antwoord: "Ja", datum: "2026-12-19" };
  gelijk(W.beantwoord(md, JSON.parse(JSON.stringify(a))), app("beantwoordVraag")(md, vraag, 5, a.moment, "Ja", a.datum).tekst);
});

// --- de kopie om zonder bereik te openen ---------------------------------------------------

test("bewaarKopie en leesKopie: wat gelezen werd, met het moment; vergeetSleutel wist het", () => {
  const opslag = new Map();
  const oud = context.localStorage;
  context.localStorage = { getItem: (k) => opslag.get(k) ?? null, setItem: (k, v) => opslag.set(k, String(v)), removeItem: (k) => opslag.delete(k) };
  try {
    const D = vm.runInContext("Date", context);
    gelijk(app("leesKopie")(), null, "nog niets");
    const gelezen = { taken: "## Open\n", agenda: "", mensen: [["jan-peeters", "# Jan Peeters\n"]], werklijst: null, meldingen: null };
    app("bewaarKopie")(gelezen, new D(2026, 11, 18, 21, 4));
    const kopie = app("leesKopie")();
    gelijk([JSON.stringify(kopie.gelezen), kopie.moment.getHours()], [JSON.stringify(gelezen), 21]);
    opslag.set("overzicht.kopie", "{kapot");
    gelijk(app("leesKopie")(), null, "een kapotte kopie telt niet");
    app("bewaarKopie")(gelezen, new D());
    context.localStorage.setItem("overzicht.sleutel", "s");
    app("vergeetSleutel")();
    gelijk([opslag.size, app("leesKopie")()], [0, null]);
    context.localStorage.setItem = () => { throw new Error("vol"); };
    opslag.set("overzicht.kopie", "oud");
    app("bewaarKopie")(gelezen, new D());
    gelijk(opslag.has("overzicht.kopie"), false, "past ze niet, dan liever geen dan een oude");
  } finally {
    context.localStorage = oud;
  }
});

test("wanneerGelezen: vandaag, gisteren of de dag", () => {
  const D = vm.runInContext("Date", context);
  const w = app("wanneerGelezen");
  gelijk([w(new D(2026, 11, 19, 8, 14)), w(new D(2026, 11, 18, 21, 4)), w(new D(2026, 11, 15, 17, 30))],
    ["vandaag om 08:14", "gisteren om 21:04", "dinsdag 15/12 om 17:30"]);
});

// --- schrijven naar GitHub, nagebootst ------------------------------------------------------

// Een kluis in het geheugen die antwoordt zoals de contents-API: lezen geeft
// inhoud en sha, schrijven lukt alleen met de sha van de laatste versie.
// `tussendoor` laat zoveel keer iemand anders vlak voor het schrijven iets
// wijzigen; `status` laat elk schrijven met die code mislukken.
function nepGitHub(bestanden, { tussendoor = 0, status = null, antwoordWeg = 0 } = {}) {
  const kluis = new Map(Object.entries(bestanden).map(([pad, inhoud]) => [pad, { inhoud, sha: "sha0" }]));
  const log = { gelezen: 0, geschreven: 0, berichten: [] };
  let versie = 0;
  const antwoord = (code, lijf = {}) => ({ ok: code < 300, status: code, json: async () => lijf });
  context.fetch = async (url, opties = {}) => {
    const pad = decodeURIComponent(url.split("/contents/")[1].split("?")[0]);
    const huidig = kluis.get(pad);
    if (!opties.method) {
      log.gelezen++;
      if (!huidig) return antwoord(404);
      return antwoord(200, { content: Buffer.from(huidig.inhoud, "utf8").toString("base64"), sha: huidig.sha });
    }
    const lijf = JSON.parse(opties.body);
    if (status) return antwoord(status);
    if (tussendoor > 0 && huidig) {
      tussendoor--;
      kluis.set(pad, { inhoud: `${huidig.inhoud}iets van een ander\n`, sha: `sha${++versie}` });
      return antwoord(409);
    }
    if (huidig ? lijf.sha !== huidig.sha : lijf.sha) return antwoord(huidig ? 409 : 422);
    if (!huidig && !lijf.sha && kluis.has(pad)) return antwoord(422);
    log.geschreven++;
    log.berichten.push(lijf.message);
    kluis.set(pad, { inhoud: Buffer.from(lijf.content, "base64").toString("utf8"), sha: `sha${++versie}` });
    // Het schrijven lukte, maar het antwoord gaat onderweg verloren.
    if (antwoordWeg > 0) { antwoordWeg--; throw new TypeError("Failed to fetch"); }
    return antwoord(200, {});
  };
  const zet = (pad, inhoud) => kluis.set(pad, { inhoud, sha: `sha${++versie}` });
  return { kluis: (pad) => kluis.get(pad)?.inhoud, log, zet };
}

const plus = (regel) => (inhoud) => `${inhoud}${regel}\n`;

testWacht("wijzigBestand: leest vers, schrijft terug met de sha", async () => {
  const gh = nepGitHub({ "taken.md": "## Open\n" });
  const nieuw = await app("wijzigBestand")("taken.md", "s", "Taak via de app", plus("- [ ] Iets"));
  gelijk([nieuw, gh.kluis("taken.md"), gh.log.berichten], ["## Open\n- [ ] Iets\n", "## Open\n- [ ] Iets\n", ["Taak via de app"]]);
});

testWacht("wijzigBestand: botst het, dan opnieuw op de nieuwe versie, tot drie keer", async () => {
  const gh = nepGitHub({ "taken.md": "## Open\n" }, { tussendoor: 2 });
  await app("wijzigBestand")("taken.md", "s", "x", plus("- [ ] Iets"));
  gelijk(gh.kluis("taken.md"), "## Open\niets van een ander\niets van een ander\n- [ ] Iets\n", "de wijziging van de ander blijft");
  gelijk(gh.log.gelezen, 3);
  const gh2 = nepGitHub({ "taken.md": "## Open\n" }, { tussendoor: 3 });
  await gooitWacht(() => app("wijzigBestand")("taken.md", "s", "x", plus("- [ ] Iets")), "veranderde net");
  gelijk(gh2.kluis("taken.md").includes("- [ ] Iets"), false);
});

testWacht("wijzigBestand: een bestand dat er niet is", async () => {
  nepGitHub({});
  await gooitWacht(() => app("wijzigBestand")("taken.md", "s", "x", plus("a")), "kon niet gelezen worden (404)");
  const gh = nepGitHub({});
  await app("wijzigBestand")("inbox/gedachten.md", "s", "x", plus("a"), { alsNieuw: "# Kop\n" });
  gelijk(gh.kluis("inbox/gedachten.md"), "# Kop\na\n");
});

testWacht("wijzigBestand: alleenNieuw overschrijft nooit", async () => {
  const gh = nepGitHub({ "mensen/jan-peeters.md": "# Jan Peeters\n" });
  await gooitWacht(() => app("wijzigBestand")("mensen/jan-peeters.md", "s", "x", () => "# Ander\n", { alleenNieuw: true }), "bestaat al");
  gelijk([gh.kluis("mensen/jan-peeters.md"), gh.log.geschreven], ["# Jan Peeters\n", 0]);
  await app("wijzigBestand")("mensen/eva-cee.md", "s", "x", () => "# Eva Cee\n", { alleenNieuw: true });
  gelijk(gh.kluis("mensen/eva-cee.md"), "# Eva Cee\n");
});

testWacht("wijzigBestand: een sleutel die niet mag schrijven of verlopen is", async () => {
  nepGitHub({ "taken.md": "x\n" }, { status: 403 });
  await gooitWacht(() => app("wijzigBestand")("taken.md", "s", "x", plus("a")), "mag niet schrijven");
  nepGitHub({}, { status: 403 });
  await gooitWacht(() => app("wijzigBestand")("inbox/x.md", "s", "x", plus("a"), { alsNieuw: "" }), "mag niet schrijven");
  nepGitHub({ "taken.md": "x\n" }, { status: 401 });
  await gooitWacht(() => app("wijzigBestand")("taken.md", "s", "x", plus("a")), "niet aanvaard");
});

testWacht("wijzigBestand: geen verbinding geeft een netwerkfout voor de wachtrij", async () => {
  context.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
  let fout;
  try { await app("wijzigBestand")("taken.md", "s", "x", plus("a")); } catch (f) { fout = f; }
  gelijk([fout.message, fout.netwerk], ["Geen verbinding met GitHub.", true]);
});

testWacht("schrijfGedachte: begint het bestand met de kop als het er nog niet is", async () => {
  const gh = nepGitHub({});
  await app("schrijfGedachte")("s", new (vm.runInContext("Date", context))(2026, 11, 19, 9, 5), "Eerste gedachte");
  const inhoud = gh.kluis("inbox/gedachten.md");
  gelijk([inhoud.startsWith(app("GEDACHTEN_KOP").replace(/\s*$/, "")), inhoud.endsWith("## 2026-12-19 09:05\n\nEerste gedachte\n")], [true, true]);
});

testWacht("onzeker: viel het antwoord weg, dan niet een tweede keer schrijven", async () => {
  const W = app("wijzigBestand");
  // Het kwam aan: bij het opnieuw proberen staat de nieuwe tekst er al.
  let gh = nepGitHub({ "taken.md": "## Open\n" }, { antwoordWeg: 1 });
  let fout;
  try { await W("taken.md", "s", "x", plus("- [ ] Iets")); } catch (f) { fout = f; }
  gelijk([fout.netwerk, Boolean(fout.onzeker), fout.onzeker.sha], [true, true, "sha0"]);
  await W("taken.md", "s", "x", plus("- [ ] Iets"), { onzeker: fout.onzeker });
  gelijk([gh.kluis("taken.md"), gh.log.geschreven], ["## Open\n- [ ] Iets\n", 1], "één keer");
  // Het kwam niet aan: de sha is nog dezelfde, dus gewoon schrijven.
  gh = nepGitHub({ "taken.md": "## Open\n" });
  await W("taken.md", "s", "x", plus("- [ ] Iets"), { onzeker: { sha: "sha0", afdruk: "?" } });
  gelijk(gh.kluis("taken.md"), "## Open\n- [ ] Iets\n");
  // Het kwam aan en daarna schreef een ander: niet raden, maar zeggen.
  gh = nepGitHub({ "taken.md": "## Open\n" }, { antwoordWeg: 1 });
  try { await W("taken.md", "s", "x", plus("- [ ] Iets")); } catch (f) { fout = f; }
  gh.zet("taken.md", "## Open\n- [ ] Iets\n- [ ] Van een ander\n");
  await gooitWacht(() => W("taken.md", "s", "x", plus("- [ ] Iets"), { onzeker: fout.onzeker }), "Niet zeker");
  gelijk(gh.kluis("taken.md"), "## Open\n- [ ] Iets\n- [ ] Van een ander\n", "niets dubbel");
});

testWacht("wachtrij: wat wacht voor een bestand, gaat voor; een verloren antwoord wordt onthouden", async () => {
  const opslag = new Map([["overzicht.sleutel", "s"]]);
  const oud = context.localStorage;
  context.localStorage = { getItem: (k) => opslag.get(k) ?? null, setItem: (k, v) => opslag.set(k, String(v)), removeItem: (k) => opslag.delete(k) };
  try {
    const stand = app("stand");
    stand.mensen = new Set(); stand.items = []; stand.echt = new Map(); stand.bronnen = new Map();
    const taak = (tekst) => ({ soort: "taak", pad: "taken.md", bericht: "Taak toegevoegd via de app", beschrijving: tekst,
      args: { tekst, categorie: "Persoonlijk", termijn: "2026-12-22", datum: "2026-12-19", wacht: "", elke: "" } });
    // Zonder bereik in de rij; dan met bereik iets nieuws voor hetzelfde bestand: dat schuift aan.
    context.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
    gelijk(await app("schrijfOfWacht")("s", taak("Eerste")), null);
    const gh = nepGitHub({ "taken.md": "## Open\n" });
    gelijk(await app("schrijfOfWacht")("s", taak("Tweede")), null, "schuift aan in plaats van voor te steken");
    const klaar = async () => { for (let i = 0; i < 1000 && app("wachtrijBezig"); i++) await new Promise((k) => setImmediate(k)); };
    await klaar();
    await app("verwerkWachtrij")();
    const t = gh.kluis("taken.md");
    gelijk([t.indexOf("Eerste") > 0, t.indexOf("Eerste") < t.indexOf("Tweede"), JSON.parse(opslag.get("overzicht.wachtrij")).length],
      [true, true, 0]);
    // Een verloren antwoord in de rij: daarna niet dubbel.
    const gh2 = nepGitHub({ "taken.md": "## Open\n" }, { antwoordWeg: 1 });
    gelijk(await app("schrijfOfWacht")("s", taak("Derde")), null);
    gelijk(Boolean(JSON.parse(opslag.get("overzicht.wachtrij"))[0].onzeker), true, "onzeker gaat mee in de rij");
    await app("verwerkWachtrij")();
    gelijk([gh2.kluis("taken.md").split("Derde").length - 1, gh2.log.geschreven], [1, 1]);
  } finally {
    context.localStorage = oud;
    context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
  }
});

test("notitie weg of bewerken: herkent de notitie, ook als ze verschoof", () => {
  const herken = { moment: "2026-12-17 11:30", eerste: "Teruggebeld," };
  // Notitie 0 is intussen al weg: volgnummer 1 bestaat niet meer, maar ze wordt gevonden op 0.
  const zonderEerste = app("verwijderNotitie")(TAKEN, LEVERANCIER, 5, 0, "Dubbel", "2026-12-19 10:00").tekst;
  const r = app("verwijderNotitie")(zonderEerste, LEVERANCIER, 5, 1, "Weg", "2026-12-19 10:05", herken).tekst;
  gelijk(r.includes("Notitie 2026-12-17 11:30 weggehaald"), true);
  // Volgnummer 0 is nu een andere notitie dan bedoeld: niet die weghalen.
  gooit(() => app("verwijderNotitie")(r, LEVERANCIER, 5, 0, "Weg", "2026-12-19 10:06", herken), "staat niet meer zo");
  gelijk(app("bewerkNotitie")(TAKEN, LEVERANCIER, 5, 0, "Nieuw", "2026-12-19 10:00", herken).tekst.includes("Was: Teruggebeld, / hij stuurt ze maandag"), true,
    "volgnummer 0 klopt niet, de herkende notitie wordt bewerkt");
});

testWacht("geen toegang: 404 en 403 weigeren, behalve te veel aanvragen", async () => {
  const antwoord = (status, kop = {}) => async () => ({ ok: false, status, headers: { get: (n) => kop[n] ?? null } });
  for (const [status, kop, verwacht] of [[404, {}, true], [403, {}, true], [403, { "x-ratelimit-remaining": "0" }, false]]) {
    context.fetch = antwoord(status, kop);
    let fout;
    try { await app("vraagGitHub")("taken.md", "s"); } catch (f) { fout = f; }
    gelijk(Boolean(fout.toegang), verwacht, `${status} ${JSON.stringify(kop)}`);
  }
  context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
});

test("vergeetSleutel: ook de wachtrij en het klad van een gedachte", () => {
  const opslag = new Map([["overzicht.sleutel", "s"], ["overzicht.wachtrij", "[{}]"], ["overzicht.gedachte", "half"], ["overzicht.kopie", "{}"]]);
  const oud = context.localStorage;
  context.localStorage = { getItem: (k) => opslag.get(k) ?? null, setItem: (k, v) => opslag.set(k, String(v)), removeItem: (k) => opslag.delete(k) };
  try { app("vergeetSleutel")(); } finally { context.localStorage = oud; }
  gelijk([...opslag.keys()], []);
});

testWacht("gedachte zonder bereik: wacht, met het uur van toen, en komt later in de inbox", async () => {
  const opslag = new Map([["overzicht.sleutel", "s"]]);
  const oud = context.localStorage;
  context.localStorage = { getItem: (k) => opslag.get(k) ?? null, setItem: (k, v) => opslag.set(k, String(v)), removeItem: (k) => opslag.delete(k) };
  try {
    const stand = app("stand");
    stand.mensen = new Set(); stand.items = []; stand.echt = new Map(); stand.bronnen = new Map();
    const D = vm.runInContext("Date", context);
    context.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
    gelijk(await app("schrijfGedachte")("s", new D(2026, 11, 19, 7, 42), "In de auto bedacht\n\nnog een regel"), false, "wacht");
    gelijk(app("wachtendeGedachten")(), [{ moment: "2026-12-19 07:42", tekst: "In de auto bedacht\n\nnog een regel" }]);
    const gh = nepGitHub({});
    await app("verwerkWachtrij")();
    const inhoud = gh.kluis("inbox/gedachten.md");
    gelijk([inhoud.startsWith("# Gedachten uit de app"), inhoud.endsWith("## 2026-12-19 07:42\n\nIn de auto bedacht\n\nnog een regel\n")], [true, true]);
    gelijk([app("wachtendeGedachten")().length, stand.bronnen.has("inbox/gedachten.md"), gh.log.berichten], [0, false, ["Gedachte in de inbox via de app"]],
      "niet in de lijsten of het zoeken");
  } finally {
    context.localStorage = oud;
    context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
  }
});

// --- meerdere repo's ---------------------------------------------------------------------------
//
// Verzonnen repo's: "Voorbeeld/kluis" als eigen kluis, "Voorbeeld/samen" als
// gedeelde. Na elke test weer de eigen kluis van vroeger, zonder gedeelde.

function metRepos(kluizen, doe) {
  app("zetKluizen")(kluizen);
  try { return doe(); } finally { app("zetKluizen")(null); }
}
const TWEE = { kluis: { eigenaar: "Voorbeeld", repo: "kluis", tak: "main" }, gedeeld: [{ eigenaar: "Voorbeeld", repo: "samen", tak: "main" }] };
const ALLEEN_SAMEN = { kluis: null, gedeeld: [{ eigenaar: "Voorbeeld", repo: "samen", tak: "main" }] };

test("herkenRepo: eigen kluis, gedeelde repo of geen van beide", () => {
  const b = (...namen) => namen.map((n) => (n.endsWith("/") ? { name: n.slice(0, -1), type: "dir" } : { name: n, type: "file" }));
  gelijk(app("herkenRepo")(b("mensen/", "taken.md", "agenda.md")), "kluis");
  gelijk(app("herkenRepo")(b("agenda.md", "taken.md")), "gedeeld");
  gelijk(app("herkenRepo")(b("agenda.md")), "gedeeld");
  gelijk(app("herkenRepo")(b("mensen/", "agenda.md")), "gedeeld", "zonder taken.md geen eigen kluis");
  gelijk(app("herkenRepo")(b("index.html", "app.js")), null);
});

test("kiesKluizen: de eerste eigen kluis en alle gedeelde", () => {
  const r = (repo, soort) => ({ eigenaar: "Voorbeeld", repo, tak: "main", soort });
  gelijk(app("kiesKluizen")([r("samen", "gedeeld"), r("kluis", "kluis"), r("tweede", "kluis")]),
    { kluis: { eigenaar: "Voorbeeld", repo: "kluis", tak: "main" }, gedeeld: [{ eigenaar: "Voorbeeld", repo: "samen", tak: "main" }] });
  gelijk(app("kiesKluizen")([r("samen", "gedeeld")]), ALLEEN_SAMEN);
  gelijk(app("kiesKluizen")([]), null);
});

test("deelPad: de eigen kluis zonder voorvoegsel, een gedeelde repo met", () => {
  metRepos(TWEE, () => {
    const eigen = app("deelPad")("taken.md");
    gelijk([eigen.repo.repo, eigen.pad, eigen.gedeeld], ["kluis", "taken.md", null]);
    const samen = app("deelPad")("Voorbeeld/samen:agenda.md");
    gelijk([samen.repo.repo, samen.pad, samen.gedeeld.repo], ["samen", "agenda.md", "samen"]);
    gelijk(app("deelPad")("mensen/jan-peeters.md").pad, "mensen/jan-peeters.md");
    gelijk(app("padIn")("Voorbeeld/samen", "taken.md"), "Voorbeeld/samen:taken.md");
    gelijk(app("padIn")("", "taken.md"), "taken.md");
    gelijk(app("padInZin")("Voorbeeld/samen:agenda.md"), "agenda.md in samen");
    gelijk(app("apiUrl")("Voorbeeld/samen:agenda.md"), "https://api.github.com/repos/Voorbeeld/samen/contents/agenda.md");
    gelijk(app("apiUrl")("taken.md"), "https://api.github.com/repos/Voorbeeld/kluis/contents/taken.md");
    gooit(() => app("apiUrl")("Voorbeeld/weg:agenda.md"), "leest Voorbeeld/weg niet meer");
  });
  metRepos(ALLEEN_SAMEN, () => gooit(() => app("apiUrl")("taken.md"), "geen eigen kluis"));
});

test("zetKluizen: zonder iets bewaard de eigen kluis van vroeger", () => {
  app("zetKluizen")(null);
  gelijk([app("KLUIS").repo, app("GEDEELD").length], ["Copain", 0]);
});

test("leesBestand: een gedeelde agenda krijgt haar eigen pad", () => {
  metRepos(TWEE, () => {
    const md = regels("## Wat eraan komt", "", "- [ ] Etentje bij de buren om 19u — 2026-12-18, eigen zeggen, via de app [due:: 2026-12-26]");
    const [a] = app("leesBestand")("Voorbeeld/samen:agenda.md", md);
    gelijk([a.bron, a.pad, a.gedeeld, a.termijn], ["afspraak", "Voorbeeld/samen:agenda.md", "samen", "2026-12-26"]);
    gelijk(app("hoortBij")(a, "Voorbeeld/samen:agenda.md"), true);
    gelijk(app("hoortBij")(a, "agenda.md"), false, "niet bij de agenda van de eigen kluis");
    const [b] = app("leesBestand")("agenda.md", md);
    gelijk([b.pad, b.gedeeld], ["agenda.md", undefined]);
    gelijk([app("inLijsten")("Voorbeeld/samen:taken.md"), app("SOORT_VAN_PAD")("Voorbeeld/samen:taken.md")], [true, "taak"]);
  });
});

test("leesSnel: #samen zet een taak of afspraak in de gedeelde repo", () => {
  metRepos(TWEE, () => {
    gelijk(app("leesSnel")("Cadeau kopen #samen #pe vr"),
      { tekst: "Cadeau kopen", categorie: "Persoonlijk", termijn: "2026-12-25", wacht: "", waar: "Voorbeeld/samen" });
    gelijk(app("leesSnelSoort")("afspraak etentje om 19u #samen morgen").waar, "Voorbeeld/samen");
    gelijk(app("leesSnel")("Cadeau kopen #pe vr").waar, "", "zonder #samen in de eigen kluis");
  });
  metRepos(ALLEEN_SAMEN, () => gelijk(app("leesSnel")("Cadeau kopen #pe vr").waar, "Voorbeeld/samen", "zonder eigen kluis altijd samen"));
  gelijk(app("leesSnel")("Iets #samen vr").waar, "", "zonder gedeelde repo telt #samen niet");
});

test("verwerkGelezen: zonder eigen kluis alleen de gedeelde repo", () => {
  metRepos(ALLEEN_SAMEN, () => {
    const stand = app("stand");
    app("verwerkGelezen")({ taken: null, agenda: null, mensen: [], werklijst: null, meldingen: null, gedeeld: [
      { id: "Voorbeeld/samen", taken: regels("## Open", "", "- [ ] Dakgoot laten nakijken — 2026-12-10, eigen zeggen [due:: 2027-01-05] [cat:: Persoonlijk]"),
        agenda: "" },
      { id: "Voorbeeld/oud", taken: "- [ ] Van een repo die dit toestel niet meer leest [due:: 2027-01-05]", agenda: "" },
    ] });
    gelijk(stand.items.map((i) => [i.bron, i.pad, i.gedeeld]), [["taak", "Voorbeeld/samen:taken.md", "samen"]]);
    gelijk([...stand.bronnen.keys()], ["Voorbeeld/samen:taken.md", "Voorbeeld/samen:agenda.md"]);
    gelijk(stand.geladen, true);
  });
});

test("verwerkGelezen: een gedeelde repo die niet lukte, valt weg en wordt gemeld", () => {
  metRepos(TWEE, () => {
    const stand = app("stand");
    app("verwerkGelezen")({ taken: regels("## Open", ""), agenda: "", mensen: [], werklijst: null, meldingen: null,
      gedeeld: [{ id: "Voorbeeld/samen", fout: "Geen toegang tot samen." }] });
    gelijk([[...stand.bronnen.keys()], stand.onleesbaar.map((g) => g.fout)], [["taken.md", "agenda.md"], ["Geen toegang tot samen."]]);
  });
});

testWacht("wijzigBestand: schrijft in de gedeelde repo, op haar tak", async () => {
  app("zetKluizen")({ kluis: null, gedeeld: [{ eigenaar: "Voorbeeld", repo: "samen", tak: "hoofd" }] });
  const gezien = [];
  context.fetch = async (url, opties = {}) => {
    gezien.push([opties.method || "GET", url, opties.body ? JSON.parse(opties.body).branch : null]);
    if (!opties.method) return { ok: true, status: 200, headers: { get: () => null },
      json: async () => ({ content: Buffer.from("## Open\n", "utf8").toString("base64"), sha: "sha0" }) };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}) };
  };
  try {
    await app("wijzigBestand")("Voorbeeld/samen:taken.md", "s", "Taak toegevoegd via de app", plus("- [ ] Iets"));
    gelijk(gezien, [
      ["GET", "https://api.github.com/repos/Voorbeeld/samen/contents/taken.md?ref=hoofd", null],
      ["PUT", "https://api.github.com/repos/Voorbeeld/samen/contents/taken.md", "hoofd"],
    ]);
  } finally {
    app("zetKluizen")(null);
    context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
  }
});

testWacht("leesAlles: een gedeelde repo die niet lukt, raakt de eigen kluis niet", async () => {
  app("zetKluizen")(TWEE);
  const vragen = [];
  const blob = (text) => ({ text, isTruncated: false, isBinary: false });
  const ok = (lijf, status = 200) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => lijf, text: async () => "" });
  context.fetch = async (url, opties = {}) => {
    if (url.endsWith("/graphql")) {
      const lijf = JSON.parse(opties.body);
      vragen.push(lijf.variables ? "eigen" : "gedeeld");
      if (lijf.variables) {
        return ok({ data: { repository: { taken: blob("## Open\n"), agenda: blob(""), werklijst: null, meldingen: null, mensen: { entries: [] } } } });
      }
      // De sleutel mag niet in de gedeelde repo: GraphQL weigert de hele vraag.
      return ok({ data: null, errors: [{ message: "Resource not accessible by personal access token" }] });
    }
    return ok({ message: "Not Found" }, 404); // en bestand per bestand ook niet
  };
  try {
    const gelezen = await app("leesAlles")("s");
    gelijk(vragen.sort(), ["eigen", "gedeeld"], "twee aparte aanvragen");
    gelijk([gelezen.taken, gelezen.gedeeld.map((g) => g.id), Boolean(gelezen.gedeeld[0].fout)], ["## Open\n", ["Voorbeeld/samen"], true],
      "de gedeelde repo lukt niet, de eigen kluis wel");
  } finally {
    app("zetKluizen")(null);
    context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
  }
});

testWacht("leesAlles: een lege gedeelde repo is leeg, geen fout", async () => {
  app("zetKluizen")(ALLEEN_SAMEN);
  context.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null },
    json: async () => ({ data: { g0: { taken: null, agenda: null } } }) });
  try {
    gelijk((await app("leesAlles")("s")).gedeeld, [{ id: "Voorbeeld/samen", taken: "", agenda: "" }]);
  } finally {
    app("zetKluizen")(null);
    context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
  }
});

testWacht("leesAlles: zonder eigen kluis en zonder gedeelde repo die lukt, is de toegang geweigerd", async () => {
  app("zetKluizen")(ALLEEN_SAMEN);
  context.fetch = async (url) => (url.endsWith("/graphql")
    ? { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data: { g0: null }, errors: [{ path: ["g0"], message: "x" }] }) }
    : { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}), text: async () => "" });
  try {
    let fout = null;
    try { await app("leesAlles")("s"); } catch (f) { fout = f; }
    gelijk([Boolean(fout), fout && fout.toegang], [true, true]);
  } finally {
    app("zetKluizen")(null);
    context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
  }
});

testWacht("zoekRepos: alleen privé-repo's waarin de sleutel mag schrijven", async () => {
  const repo = (naam, extra) => ({ full_name: `Voorbeeld/${naam}`, name: naam, owner: { login: "Voorbeeld" }, default_branch: "main",
    private: true, permissions: { push: true }, ...extra });
  const inhoud = {
    kluis: [{ name: "mensen", type: "dir" }, { name: "taken.md", type: "file" }],
    samen: [{ name: "agenda.md", type: "file" }],
    openbaar: [{ name: "agenda.md", type: "file" }],
    lezen: [{ name: "agenda.md", type: "file" }],
  };
  const gevraagd = [];
  context.fetch = async (url) => {
    const ok = (lijf) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => lijf });
    if (url.includes("/user/repos")) {
      return ok([repo("kluis"), repo("samen"), repo("openbaar", { private: false }), repo("lezen", { permissions: { push: false } })]);
    }
    const naam = url.split("/repos/Voorbeeld/")[1].split("/")[0];
    gevraagd.push(naam);
    return ok(inhoud[naam]);
  };
  try {
    gelijk(await app("zoekRepos")("s"), TWEE);
    gelijk(gevraagd.sort(), ["kluis", "samen"], "openbare en alleen-lezen repo's worden niet eens bekeken");
  } finally {
    context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
  }
});

test("snel invoeren in een gedeelde repo: eerst kiezen, taak of afspraak", () => {
  metRepos(ALLEEN_SAMEN, () => {
    const zonder = app("leesSnelSoort")("Dinertje samen vr");
    gelijk([zonder.soort, app("moetKiezen")(zonder)], ["taak", true], "zonder woord vooraan moet ze kiezen");
    const taak = app("leesSnelSoort")("taak Dinertje samen vr");
    gelijk([taak.soort, taak.tekst, taak.termijn, app("moetKiezen")(taak)], ["taak", "Dinertje samen", "2026-12-25", false]);
    gelijk(app("volledig")(taak), true, "geen categorie nodig in een gedeelde repo");
    const afspraak = app("leesSnelSoort")("afspraak Dinertje samen vr");
    gelijk([afspraak.soort, afspraak.waar, app("moetKiezen")(afspraak)], ["afspraak", "Voorbeeld/samen", false]);
  });
  metRepos(TWEE, () => {
    gelijk(app("moetKiezen")(app("leesSnelSoort")("Offerte sturen #bns vr")), false, "in de eigen kluis blijft het een taak");
    gelijk(app("moetKiezen")(app("leesSnelSoort")("Dinertje #samen vr")), true);
    gelijk(app("volledig")(app("leesSnel")("Offerte sturen vr")), false, "in de eigen kluis wel een categorie");
  });
  metRepos(ALLEEN_SAMEN, () => {
    const keuze = app("toonSnelKeuze")(app("leesSnelSoort")("Dinertje samen vr"));
    gelijk([keuze.includes("Taak, af tegen vr 25/12"), keuze.includes("Afspraak op vr 25/12")], [true, true]);
  });
});

testWacht("schrijfNieuweTaak: in een gedeelde repo altijd [cat:: Samen]", async () => {
  app("zetKluizen")(ALLEEN_SAMEN);
  const stand = app("stand");
  stand.mensen = new Set(); stand.items = []; stand.echt = new Map(); stand.bronnen = new Map();
  const oud = context.localStorage;
  context.localStorage = { getItem: (k) => (k === "overzicht.sleutel" ? "s" : null), setItem() {}, removeItem() {} };
  const gh = nepGitHub({ "taken.md": "## Open\n" });
  try {
    await app("schrijfNieuweTaak")({ tekst: "Dakgoot laten nakijken", categorie: "BNS", termijn: "2027-01-05", wacht: "" });
    gelijk(gh.kluis("taken.md"), "## Open\n\n- [ ] Dakgoot laten nakijken — 2026-12-19, eigen zeggen, via de app [cat:: Samen] [due:: 2027-01-05]\n");
    gelijk(gh.log.berichten, ["Taak toegevoegd via de app"], "geen melding in een inbox");
  } finally {
    context.localStorage = oud;
    app("zetKluizen")(null);
    context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
  }
});

test("leesRepoVeld: eigenaar/naam, ook als adres", () => {
  gelijk(app("leesRepoVeld")("Voorbeeld/samen"), { eigenaar: "Voorbeeld", repo: "samen", tak: "main" });
  gelijk(app("leesRepoVeld")("https://github.com/Voorbeeld/samen.git"), { eigenaar: "Voorbeeld", repo: "samen", tak: "main" });
  gelijk(app("leesRepoVeld")("samen"), null);
});

// --- uitslag ---------------------------------------------------------------------------------

(async () => {
  for (const doe of latere) await doe();
  context.fetch = () => Promise.reject(new Error("Geen netwerk in de tests."));
  for (const m of mislukt) console.log(m);
  console.log(`${geslaagd} geslaagd, ${mislukt.length} mislukt.`);
  process.exitCode = mislukt.length ? 1 : 0;
})();
