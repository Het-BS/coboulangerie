// Overzicht van de kluis: leest taken.md uit de Copain-repo via de
// Contents-API van GitHub en toont de open taken, gesorteerd op einddatum.
// Voorlopig alleen lezen. Afvinken en toevoegen komen later.

const KLUIS = {
  eigenaar: "Het-BS",
  repo: "Copain",
  tak: "main",
};

const SLEUTEL_OPSLAG = "overzicht.sleutel";

const el = (id) => document.getElementById(id);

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

async function haalBestand(pad, sleutel) {
  const url =
    `https://api.github.com/repos/${KLUIS.eigenaar}/${KLUIS.repo}` +
    `/contents/${encodeURIComponent(pad)}?ref=${KLUIS.tak}`;
  const antwoord = await fetch(url, {
    headers: {
      Accept: "application/vnd.github.raw+json",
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
      `Geen toegang tot ${pad}. Heeft de sleutel leesrecht op de inhoud van ${KLUIS.repo}?`
    );
  }
  if (!antwoord.ok) {
    throw new Error(`GitHub antwoordde met ${antwoord.status}.`);
  }
  return antwoord.text();
}

// --- taken.md lezen ------------------------------------------------------------

// Een taak begint op een regel "- [ ] " zonder inspringing. De regels die
// erna ingesprongen staan, horen er nog bij.
function leesTaken(markdown) {
  const regels = markdown.split(/\r?\n/);
  const taken = [];
  let huidige = null;

  regels.forEach((regel, index) => {
    const begin = regel.match(/^- \[( |x|X)\] (.*)$/);
    if (begin) {
      huidige = {
        regelnummer: index + 1,
        af: begin[1] !== " ",
        delen: [begin[2].trim()],
      };
      taken.push(huidige);
    } else if (huidige && /^\s+\S/.test(regel)) {
      huidige.delen.push(regel.trim());
    } else {
      huidige = null;
    }
  });

  return taken.map((taak) => {
    let tekst = taak.delen.join(" ");
    const termijn = tekst.match(/\[due::\s*(\d{4}-\d{2}-\d{2})\s*\]/);
    tekst = tekst.replace(/\s*\[due::[^\]]*\]/, "").trim();

    // De herkomst begint bij het eerste " — " dat gevolgd wordt door een datum.
    let herkomst = "";
    const knip = tekst.search(/\s—\s*\d{4}-\d{2}-\d{2}/);
    if (knip !== -1) {
      herkomst = tekst.slice(knip).replace(/^\s—\s*/, "");
      tekst = tekst.slice(0, knip).trim();
    }

    return {
      regelnummer: taak.regelnummer,
      af: taak.af,
      tekst,
      herkomst,
      termijn: termijn ? termijn[1] : null,
    };
  });
}

// --- tonen -------------------------------------------------------------------------

function ontsnap(tekst) {
  return tekst
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Obsidian-links en code leesbaar maken: [[pad|naam]] wordt "naam".
function opmaak(tekst) {
  return ontsnap(tekst)
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, (_, pad) => pad.split("/").pop())
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function vandaagISO() {
  const nu = new Date();
  const m = String(nu.getMonth() + 1).padStart(2, "0");
  const d = String(nu.getDate()).padStart(2, "0");
  return `${nu.getFullYear()}-${m}-${d}`;
}

function dagenTot(iso) {
  const [j, m, d] = iso.split("-").map(Number);
  const doel = new Date(j, m - 1, d);
  const nu = new Date();
  const vandaag = new Date(nu.getFullYear(), nu.getMonth(), nu.getDate());
  return Math.round((doel - vandaag) / 86400000);
}

const DAGEN = ["zo", "ma", "di", "wo", "do", "vr", "za"];

function toonDatum(iso) {
  const [j, m, d] = iso.split("-").map(Number);
  const datum = new Date(j, m - 1, d);
  const jaar = j === new Date().getFullYear() ? "" : `/${j}`;
  return `${DAGEN[datum.getDay()]} ${d}/${m}${jaar}`;
}

function omschrijfTermijn(iso) {
  const dagen = dagenTot(iso);
  if (dagen < 0) return `${-dagen} d te laat · ${toonDatum(iso)}`;
  if (dagen === 0) return "vandaag";
  if (dagen === 1) return "morgen";
  return `${toonDatum(iso)} · over ${dagen} d`;
}

function groep(taak) {
  if (!taak.termijn) return "Zonder einddatum";
  const dagen = dagenTot(taak.termijn);
  if (dagen < 0) return "Te laat";
  if (dagen === 0) return "Vandaag";
  if (dagen <= 7) return "Deze week";
  if (dagen <= 31) return "Deze maand";
  return "Later";
}

const VOLGORDE = ["Te laat", "Vandaag", "Deze week", "Deze maand", "Later", "Zonder einddatum"];

function toonTaken(taken) {
  const open = taken
    .filter((t) => !t.af)
    .sort((a, b) => (a.termijn || "9999").localeCompare(b.termijn || "9999"));

  const groepen = new Map(VOLGORDE.map((naam) => [naam, []]));
  open.forEach((taak) => groepen.get(groep(taak)).push(taak));

  const vandaag = vandaagISO();
  const html = [];
  for (const [naam, lijst] of groepen) {
    if (!lijst.length) continue;
    html.push(`<h3>${naam} (${lijst.length})</h3><ul class="lijst">`);
    for (const taak of lijst) {
      const klasse = !taak.termijn
        ? ""
        : taak.termijn < vandaag
        ? "te-laat"
        : taak.termijn === vandaag
        ? "vandaag"
        : "";
      const termijn = taak.termijn
        ? `<span class="termijn">${omschrijfTermijn(taak.termijn)}</span>`
        : "";
      const herkomst = taak.herkomst
        ? `<details class="herkomst"><summary>herkomst</summary><p>${opmaak(taak.herkomst)}</p></details>`
        : "";
      html.push(
        `<li class="taak ${klasse}"><div class="tekst">${opmaak(taak.tekst)}</div>` +
          `<div class="meta">${termijn}${herkomst}</div></li>`
      );
    }
    html.push("</ul>");
  }

  el("takenlijst").innerHTML = html.length ? html.join("") : "<p>Geen open taken.</p>";
  el("taken").hidden = false;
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
  el("vernieuwen").hidden = !heeftSleutel;
  el("vergeten").hidden = !heeftSleutel;
  if (!heeftSleutel) {
    el("taken").hidden = true;
    meld("");
    return;
  }

  meld("Bezig met lezen…");
  try {
    const markdown = await haalBestand("taken.md", sleutel);
    toonTaken(leesTaken(markdown));
    const nu = new Date().toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit" });
    meld(`Gelezen om ${nu}.`);
  } catch (fout) {
    meld(fout.message, true);
  }
}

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
  laad();
});

laad();
