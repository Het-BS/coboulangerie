# CLAUDE.md

Een webapp die de kluis `Het-BS/Copain` leest en er in schrijft. Zie
`LEESMIJ.md`. De afspraken van de kluis staan in de `CLAUDE.md` van die repo
en gelden hier ook, vooral deze:

- **Alles in het Nederlands**: code, commentaar, bestandsnamen, teksten,
  commitberichten.
- **De kluis blijft markdown en werkt zonder deze app.** De app past zich aan
  de notities aan, nooit andersom.
- **Het dagboek groeit alleen aan.** De app schrijft nooit in een dagnotitie.
  Een gedachte gaat naar `inbox/gedachten.md`; Claude kijkt ze daar met hem
  na bij `verwerken` en zet ze pas dan in de dagnotitie.
- **Geen gegevens uit de kluis in deze repo.** Ze is openbaar.
- **Geen bibliotheken en geen bouwstap.** Drie bestanden die zo draaien,
  plus `sw.js` (de service worker, zodat de app zonder bereik opent) en het
  icoon (`icoon.svg` en twee PNG's daaruit). Daarnaast `testen.js`,
  dat niet in de app zit: draai `node testen.js` na elke wijziging aan wat de
  app schrijft, en voeg een test toe voor wat er nieuw bij komt. De
  voorbeelden erin zijn verzonnen, nooit uit de kluis.

Schrijven in de kluis gebeurt op `main`, en altijd op een vers gelezen versie
van het bestand. Afvinken wordt `- [ ]` naar `- [x]`, met `✅ JJJJ-MM-DD` vlak
voor `[cat:: …]`; `sessie` in de kluis leest dat teken en haalt de taak weg.
Een nieuwe taak krijgt verplicht een categorie (`[cat:: Paesmans]`, `BNS` of
`Persoonlijk`), een einddatum en de herkomst
"— JJJJ-MM-DD, eigen zeggen, via de app".

Een notitie bij een taak komt als ingesprongen regel onderaan het blok van die
taak: `      - Notitie JJJJ-MM-DD UU:MM, via de app: <letterlijk>`. Nooit
samengevat of verbeterd; lege regels vallen weg, verdere regels springen dieper
in.

Een toestel kan ook gedeelde repo's lezen (zie "Meer dan één repo" in
`LEESMIJ.md`). Hun paden staan in de app als `eigenaar/repo:agenda.md`; alle
lezen en schrijven gaat langs `deelPad`. Zet nooit de naam van een gedeelde
repo in de code: welke repo's, zoekt de app bij de sleutel.

GitHub Pages laat de bestanden tot 10 minuten in de browser bewaren. Zet bij
elke wijziging aan `app.js` of `stijl.css` het `?v=`-achtervoegsel in
`index.html` op een nieuwe waarde, anders draait een oude `app.js` onder een
nieuwe `index.html`. Ook de service worker bewaart `app.js` en `stijl.css`
op dat adres met `?v=`: zonder nieuwe waarde blijft de oude op het toestel.
`sw.js` raakt nooit `api.github.com`; de kopie van de kluis bewaart `app.js`.
