// De service worker: bewaart de app zelf (de pagina, de stijl, de code en het
// icoon) op het toestel, zodat ze ook zonder bereik opent. Wat er in de kluis
// staat, gaat hier nooit door: alleen bestanden van de app zelf, nooit
// api.github.com. De kopie van de kluis bewaart app.js zelf.
//
// Met bereik komt de pagina altijd eerst van GitHub Pages, zodat een nieuwe
// versie meteen werkt; app.js en stijl.css hebben een ?v= in hun adres en
// mogen dus uit de bewaarde kopie komen. Van elk bestand blijft alleen de
// nieuwste versie bewaard.

const BEWAARPLAATS = "cofour";
const PAGINA = new URL("./", self.location).href;
const GEDULD = 4000; // zo lang wacht de pagina op het net bij slecht bereik

self.addEventListener("install", (gebeurtenis) => {
  gebeurtenis.waitUntil(
    caches.open(BEWAARPLAATS)
      .then((plaats) => plaats.addAll(["icoon.svg", "icoon-180.png", "icoon-192.png"]))
      .then(() => eerstHetNet(new Request(PAGINA, { cache: "no-cache" }), PAGINA))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (gebeurtenis) => {
  gebeurtenis.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (gebeurtenis) => {
  const vraag = gebeurtenis.request;
  if (vraag.method !== "GET") return;
  const url = new URL(vraag.url);
  if (url.origin !== self.location.origin) return;

  if (vraag.mode === "navigate") {
    gebeurtenis.respondWith(pagina(vraag));
  } else if (url.search) {
    gebeurtenis.respondWith(eerstBewaard(vraag));
  } else {
    gebeurtenis.respondWith(eerstHetNet(vraag, vraag.url));
  }
});

// De pagina: van het net (met een geduld), anders de bewaarde. Altijd onder
// hetzelfde adres bewaard, ook als ze met #taken of ?iets opende.
async function pagina(vraag) {
  return eerstHetNet(new Request(PAGINA, { cache: "no-cache", credentials: "same-origin" }), PAGINA, GEDULD)
    .catch(() => fetch(vraag));
}

async function eerstHetNet(vraag, sleutel, geduld = 0) {
  const plaats = await caches.open(BEWAARPLAATS);
  try {
    const antwoord = await (geduld ? binnen(fetch(vraag), geduld) : fetch(vraag));
    if (antwoord.ok) {
      await bewaar(plaats, sleutel, antwoord.clone());
      if (sleutel === PAGINA) await haalOnderdelen(plaats, await antwoord.clone().text());
    }
    return antwoord;
  } catch (fout) {
    const bewaard = await plaats.match(sleutel);
    if (bewaard) return bewaard;
    throw fout;
  }
}

async function eerstBewaard(vraag) {
  const plaats = await caches.open(BEWAARPLAATS);
  const bewaard = await plaats.match(vraag);
  if (bewaard) return bewaard;
  const antwoord = await fetch(vraag);
  if (antwoord.ok) await bewaar(plaats, vraag.url, antwoord.clone());
  return antwoord;
}

// De stijl en de code die de pagina noemt (stijl.css?v=…, app.js?v=…), meteen
// mee bewaard, zodat de pagina en haar code altijd bij elkaar passen, ook als
// de app de eerste keer opende voor de service worker er was.
async function haalOnderdelen(plaats, html) {
  for (const [, pad] of html.matchAll(/(?:href|src)="([^":]+\?v=[^"]+)"/g)) {
    const url = new URL(pad, PAGINA).href;
    if (await plaats.match(url)) continue;
    try {
      const antwoord = await fetch(url);
      if (antwoord.ok) await bewaar(plaats, url, antwoord);
    } catch { /* dan de volgende keer */ }
  }
}

// Bewaart het antwoord en gooit oudere versies van hetzelfde bestand weg
// (app.js?v=oud als app.js?v=nieuw binnenkomt).
async function bewaar(plaats, sleutel, antwoord) {
  const nieuw = new URL(sleutel);
  for (const oud of await plaats.keys()) {
    const u = new URL(oud.url);
    if (u.pathname === nieuw.pathname && u.href !== nieuw.href) await plaats.delete(oud);
  }
  await plaats.put(sleutel, antwoord);
}

function binnen(belofte, ms) {
  return new Promise((klaar, mislukt) => {
    const wekker = setTimeout(() => mislukt(new Error("Te traag")), ms);
    belofte.then((a) => { clearTimeout(wekker); klaar(a); }, (f) => { clearTimeout(wekker); mislukt(f); });
  });
}
