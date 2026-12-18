# CLAUDE.md

Een webapp die de kluis `Het-BS/Copain` leest en er in schrijft. Zie
`LEESMIJ.md`. De afspraken van de kluis staan in de `CLAUDE.md` van die repo
en gelden hier ook, vooral deze:

- **Alles in het Nederlands**: code, commentaar, bestandsnamen, teksten,
  commitberichten.
- **De kluis blijft markdown en werkt zonder deze app.** De app past zich aan
  de notities aan, nooit andersom.
- **Het dagboek groeit alleen aan.** De app herschrijft nooit een dagnotitie.
  Ze voegt er maar één ding aan toe: een gedachte onderaan
  `## Hersenspinsels` van vandaag, letterlijk, onder `Via de app, UU:MM:`.
  Alleen regels tussenvoegen, nooit een regel weghalen of veranderen.
- **Geen gegevens uit de kluis in deze repo.** Ze is openbaar.
- **Geen bibliotheken en geen bouwstap.** Drie bestanden die zo draaien.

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

GitHub Pages laat de bestanden tot 10 minuten in de browser bewaren. Zet bij
elke wijziging aan `app.js` of `stijl.css` het `?v=`-achtervoegsel in
`index.html` op een nieuwe waarde, anders draait een oude `app.js` onder een
nieuwe `index.html`.
