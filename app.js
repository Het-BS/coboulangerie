// Overzicht van de kluis: leest taken.md, agenda.md en de lijst met mensen
// uit de Copain-repo via de Contents-API van GitHub, en toont ze als
// takenlijst en kalender. Voorlopig alleen lezen.

const KLUIS = {
  eigenaar: "Het-BS",
  repo: "Copain",
  tak: "main",
};

const SLEUTEL_OPSLAG = "overzicht.sleutel";

const CATEGORIEEN = ["Paesmans", "BNS", "Persoonlijk"];

const el = (id) => document.getElementById(id);

const stand = {
  items: [],
  tegel: null, // "te-laat" | "vandaag" | "week" | "afspraken"
  categorie: "alle",
  persoon: "alle",
  maand: null, // Date op de eerste van de maand
  gekozenDag: null, // "JJJJ-MM-DD"
};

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
  } catch {
    // niets aan te doen
  }
}

// --- GitHub ----------------------------------------------------------------

async function vraagGitHub(pad, sleutel, soort) {
  const url =
    `https://api.github.com/repos/${KLUIS.eigenaar}/${KLUIS.repo}` +
    `/contents/${pad.split("/").map(encodeURIComponent).join("/")}?ref=${KLUIS.tak}`;
  const antwoord = await fetch(url, {
    headers: {
      Accept: soort === "map" ? "application/vnd.github+json" : "application/vnd.github.raw+json",
      Authorization: `Bearer ${sleutel}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    cache: "no-store",
  });
  if (antwoord.status === 401) {
    throw new Error("De sleutel wordt niet aanvaard. Is hij verlopen?");
  }
  if (antwoord.status === 403 || antwoord.status === 404) {
    throw new Error(
      `Geen toegang tot ${pad}. Heeft de sleutel toegang tot de inhoud van ${KLUIS.repo}?`
    );
  }
  if (!antwoord.ok) {
    throw new Error(`GitHub antwoordde met ${antwoord.status}.`);
  }
  return soort === "map" ? antwoord.json() : antwoord.text();
}

// --- notities lezen ------------------------------------------------------------

// Een regel "- [ ] " zonder inspringing begint een item. De ingesprongen
// regels erna horen er nog bij.
function leesLijst(markdown, bron, mensen) {
  const regels = markdown.split(/\r?\n/);
  const ruw = [];
  let huidige = null;

  regels.forEach((regel, index) => {
    const begin = regel.match(/^- \[( |x|X)\] (.*)$/);
    if (begin) {
      huidige = { regelnummer: index + 1, af: begin[1] !== " ", delen: [begin[2].trim()] };
      ruw.push(huidige);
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
    tekst = tekst.replace(/\s*\[(due|cat)::[^\]]*\]/g, "").trim();

    // De herkomst begint bij het eerste " — " dat gevolgd wordt door een datum.
    let herkomst = "";
    const knip = tekst.search(/\s—\s*\d{4}-\d{2}-\d{2}/);
    if (knip !== -1) {
      herkomst = tekst.slice(knip).replace(/^\s—\s*/, "");
      tekst = tekst.slice(0, knip).trim();
    }

    return {
      bron,
      regelnummer: item.regelnummer,
      af: item.af,
      tekst,
      onderwerp: onderwerpVan(tekst),
      herkomst,
      termijn: termijn ? termijn[1] : null,
      categorie: categorie ? normaliseerCategorie(categorie[1]) : null,
      personen: personenIn(item.delen.join(" "), mensen),
    };
  });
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
  return ontsnap(tekst)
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

const openTaken = () => stand.items.filter((i) => i.bron === "taak" && !i.af);
const openAfspraken = () => stand.items.filter((i) => i.bron === "afspraak" && !i.af);

const TEGELS = [
  { sleutel: "te-laat", naam: "Te laat", past: (i) => i.termijn && dagenTot(i.termijn) < 0, bron: "taak" },
  { sleutel: "vandaag", naam: "Vandaag", past: (i) => i.termijn && dagenTot(i.termijn) === 0, bron: "taak" },
  { sleutel: "week", naam: "Deze week", past: (i) => i.termijn && dagenTot(i.termijn) >= 0 && dagenTot(i.termijn) <= 7, bron: "taak" },
  { sleutel: "afspraken", naam: "Afspraken deze week", past: (i) => i.termijn && dagenTot(i.termijn) >= 0 && dagenTot(i.termijn) <= 7, bron: "afspraak" },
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
  const cats = [...CATEGORIEEN];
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

function badge(categorie) {
  const naam = categorie || "Zonder";
  return `<span class="badge ${naam.toLowerCase()}">${ontsnap(naam)}</span>`;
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
      i.bron === "taak" ? badge(i.categorie) : `<span class="badge">Afspraak</span>`,
      i.termijn ? `<span class="${t}">${korteDatum(i.termijn)} · ${relatief(i.termijn)}</span>` : "",
      i.personen.length ? `<span>${ontsnap(i.personen.join(", "))}</span>` : "",
    ].join("");
    return `<tr data-item="${index}">
      <td><div class="onderwerp">${ontsnap(i.onderwerp)}</div><div class="mobiel-meta">${meta}</div></td>
      <td class="kol-cat">${i.bron === "taak" ? badge(i.categorie) : `<span class="badge">Afspraak</span>`}</td>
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
      .map((i) => `<i class="stip ${i.bron === "afspraak" ? "afspraak" : "termijn"}"></i>`).join("");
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
    ? items.map((i) => `<li class="${i.bron === "afspraak" ? "afspraak" : "termijn"}" data-item="${stand.items.indexOf(i)}">
        <div class="soort">${i.bron === "afspraak" ? "Afspraak" : `Einddatum taak · ${ontsnap(i.categorie || "Zonder")}`}</div>
        <div>${ontsnap(i.onderwerp)}</div></li>`).join("")
    : `<li class="leeg">Niets op deze dag.</li>`;
}

// --- detailpaneel ------------------------------------------------------------------------

function openDetail(index) {
  const i = stand.items[index];
  if (!i) return;
  el("detail-cat").innerHTML = i.bron === "taak" ? badge(i.categorie) : `<span class="badge">Afspraak</span>`;
  el("detail-titel").textContent = i.onderwerp;
  el("detail-datum").textContent = i.termijn ? `${korteDatum(i.termijn)} (${relatief(i.termijn)})` : "—";
  el("detail-persoon").textContent = i.personen.join(", ") || "—";
  el("detail-bron").textContent = `${i.bron === "taak" ? "taken.md" : "agenda.md"}, regel ${i.regelnummer}`;
  el("detail-tekst").innerHTML = opmaak(i.tekst);
  el("detail-herkomst").innerHTML = i.herkomst ? opmaak(i.herkomst) : "—";
  el("detail").hidden = false;
  el("sluier").hidden = false;
}

function sluitDetail() {
  el("detail").hidden = true;
  el("sluier").hidden = true;
}

// --- tabbladen -----------------------------------------------------------------------------

function huidigTab() {
  return location.hash === "#kalender" ? "kalender" : "taken";
}

function toon() {
  if (!stand.items.length) return;
  const tab = huidigTab();
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("actief", a.dataset.tab === tab));
  el("paneel-taken").hidden = tab !== "taken";
  el("paneel-kalender").hidden = tab !== "kalender";
  el("tegels").hidden = tab !== "taken";
  if (tab === "taken") {
    toonTegels();
    toonFilters();
    toonTabel();
  } else {
    toonKalender();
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
  el("vergeten").hidden = !heeftSleutel;
  if (!heeftSleutel) {
    ["tegels", "paneel-taken", "paneel-kalender"].forEach((id) => (el(id).hidden = true));
    meld("");
    return;
  }

  meld("Bezig met lezen…");
  try {
    const [taken, agenda, map] = await Promise.all([
      vraagGitHub("taken.md", sleutel),
      vraagGitHub("agenda.md", sleutel),
      vraagGitHub("mensen", sleutel, "map"),
    ]);
    const mensen = new Set(
      map.filter((b) => b.name.endsWith(".md") && b.name !== "index.md").map((b) => b.name.slice(0, -3))
    );
    stand.items = [...leesLijst(taken, "taak", mensen), ...leesLijst(agenda, "afspraak", mensen)];
    if (!stand.maand) {
      const nu = vandaag();
      stand.maand = new Date(nu.getFullYear(), nu.getMonth(), 1);
      stand.gekozenDag = iso(nu);
    }
    const tijd = new Date().toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit" });
    meld(`Gelezen om ${tijd}.`);
    toon();
  } catch (fout) {
    meld(fout.message, true);
  }
}

// --- gebeurtenissen ----------------------------------------------------------------------

el("sleutelformulier").addEventListener("submit", (gebeurtenis) => {
  gebeurtenis.preventDefault();
  const sleutel = el("sleutelveld").value.trim();
  if (!sleutel) return;
  if (!bewaarSleutel(sleutel)) {
    meld("Deze browser laat niet toe dat de sleutel bewaard wordt.", true);
    return;
  }
  el("sleutelveld").value = "";
  laad();
});

el("vernieuwen").addEventListener("click", laad);
el("vergeten").addEventListener("click", () => {
  vergeetSleutel();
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

el("detail-sluiten").addEventListener("click", sluitDetail);
el("sluier").addEventListener("click", sluitDetail);
document.addEventListener("keydown", (g) => {
  if (g.key === "Escape") sluitDetail();
});

laad();
