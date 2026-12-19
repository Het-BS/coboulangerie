# Cofour

Een webapp die de kluis (de repo `Het-BS/Copain`) leest en toont wat er
openstaat, op de gsm en op de computer. Hij draait op GitHub Pages en bevat
alleen code: de gegevens blijven in de kluis.

## Wat hij nu doet

- `taken.md`, `agenda.md` en de lijst in `mensen/` lezen van `main`. Bij het
  openen haalt één aanvraag aan de GraphQL-API van GitHub alles samen op:
  die bestanden, de notities in `mensen/` en de werklijst van BNS. Lukt dat
  niet, dan leest de app ze één voor één, zoals vroeger.
- Op het beginscherm heet de app Cofour, met een eigen icoon. Wie hem er al
  op zette als "Overzicht", haalt hem weg en zet hem er opnieuw op.
- Het scherm Vandaag, waarmee de app opent: blokken Te laat, Vandaag (met de
  afspraken van vandaag), Deze week (de zeven dagen erna), Beloftes die je
  deed (open beloftes zonder `[door:: ]` die nog niet hoger staan) en Wachten
  op een ander (taken met `[wacht:: ]` en beloftes met `[door:: ]` die nog
  niet hoger staan). Een tik opent het gewone detailpaneel.
- Openen zonder bereik: de app zelf staat op het toestel (via `sw.js`), en
  wat laatst gelezen werd ook. Lukt het lezen niet, dan toont ze die kopie,
  met bovenaan in het rood wanneer ze gelezen werd ("Geen bereik. Dit is wat
  gisteren om 21:04 gelezen werd."). Komt het bereik terug, of open je de app
  opnieuw, dan leest ze vers en schrijft ze weg wat wacht. Bij slecht bereik
  wacht de pagina hoogstens vier seconden op het net. Weigert GitHub de
  sleutel of de toegang tot de kluis (401, 403 of 404, behalve bij te veel
  aanvragen), dan toont ze de kopie niet en wist ze die, zodat een sleutel
  intrekken ook de kopie op een verloren gsm onbruikbaar maakt. "Sleutel
  vergeten op dit toestel" wist de sleutel, de vervaldatum, de kopie, wat nog
  wacht en het klad van een gedachte; wacht er nog iets, dan vraagt de app
  eerst of dat verloren mag gaan.
- Zonder bereik: een nieuwe taak, belofte, afspraak of vraag (ook via snel
  invoeren), een notitie, een verplaatsing, afvinken, bewerken, verwijderen,
  een notitie bewerken of verwijderen, wachten op een ander, koppelen aan een
  naam en een vraag beantwoorden worden op het toestel bewaard als er geen
  verbinding is. Bovenaan staat wat wacht. In de lijsten,
  de kalender en het detailpaneel staat het er meteen bij, met het label
  "wacht op bereik"; wat afgevinkt is, verdwijnt meteen. Ook als je de app
  zonder bereik opnieuw opent, liggen de wachtende wijzigingen op de bewaarde
  kopie. Een herhalende taak die zo afgevinkt wordt, komt er meteen opnieuw
  bij, met de volgende einddatum. Afvinken terugdraaien kan dan alleen door
  het in de balk bovenaan weg te gooien. Zodra er weer bereik is (of
  je de app opnieuw opent, of op "Nu proberen" tikt), schrijft de app ze weg,
  in de volgorde waarin je ze intikte, telkens op een vers gelezen versie van
  het bestand en met het tijdstip van toen. Lukt er een niet, bijvoorbeeld
  omdat de taak intussen weg is, dan blijft ze staan met de reden, en kun je
  ze weggooien.

  Wacht er al iets voor een bestand, dan komt een nieuwe wijziging aan dat
  bestand erachter in de rij, ook als er net weer bereik is, en schrijft de
  app de rij meteen weg. Zo steekt niets voor op een wijziging die er nog
  niet in staat. Valt de verbinding weg tijdens het schrijven zelf, dan weet
  de app niet of GitHub het nog kreeg. Bij het opnieuw proberen kijkt ze het
  na: staat het bestand nog zoals toen, dan schrijft ze; staat haar tekst er
  al, dan schrijft ze niets meer; en veranderde het intussen ook door iets
  anders, dan zegt ze dat je het moet nakijken, in plaats van het misschien
  een tweede keer te doen. Een notitie bewerken of weghalen zoekt de notitie
  op haar datum en eerste regel, niet alleen op haar plaats.

  Wat nog altijd bereik vraagt: "Ongedaan maken", een gedachte bewerken of
  verwijderen, een notitie voor iemand nieuw, twijfels oplossen, en wat de app pas leest als je erom vraagt
  (zoeken in `sessies/`, de terugblik, de voorbereiding uit het dagboek).
- Zoeken met "Zoeken" (het vergrootglas op de gsm) bovenaan: één veld over
  taken, afspraken, beloftes in `mensen/`, hun notities en de werklijst van
  BNS. Afgevinkte en weggehaalde dingen tellen mee: een `- [x]` die er nog
  staat, en de commentaren `<!-- … weggehaald … -->`, ook de oudere die met de
  hand geschreven zijn. Elk woord moet erin staan; hoofdletters en accenten
  tellen niet. Eerst wat open is (op datum), dan wat afgevinkt of weggehaald
  is (nieuwste eerst). Een tik op iets wat open is, opent het detailpaneel.
  Ook de sessienotities in `sessies/` doen mee, daar staat wat `sessie` uit
  `taken.md` haalde. Ze komen na de rest, nieuwste eerst, en worden pas
  gelezen als je voor het eerst zoekt: in één aanvraag, of anders de nieuwste
  40 één voor één. Gedachten vindt het niet.
- Tegels met wat te laat is, vandaag, deze week, de afspraken van deze week,
  en wat stilligt.
- Het detailpaneel: bovenaan de knoppen (Afvinken, In mijn agenda,
  Nabellen), bij een afspraak meteen de voorbereiding, dan de velden, de
  volledige tekst en de herkomst. Daaronder de functies, elk dichtgeklapt:
  Notities (met het aantal), Verplaatsen (met de datum), Wacht op een ander
  (met de naam), Bewerken en Verwijderen. Na een notitie of een verplaatsing
  blijven ze zoals ze stonden; bij een ander item gaan ze weer dicht.
- Liggengebleven: een open taak of belofte ligt stil als de nieuwste datum in
  haar blok 14 dagen of ouder is. Die datum komt uit de herkomst, een latere
  regel of een notitie; de einddatum, het ✅ en datums na vandaag tellen niet.
  Ze krijgt "ligt 3 weken stil" in de lijst en op Vandaag, en het detailpaneel
  toont wanneer ze laatst bewoog. Er wordt niets weggeschreven. De drempel is
  `STIL_NA` bovenaan `app.js`.
- Terugblik op de voorbije week, onderaan Vandaag: wat er de voorbije zeven
  dagen via de app gebeurde, per soort (afgevinkt, toegevoegd, verplaatst,
  bewerkt, verwijderd, notities, wachten, gedachten, ongedaan gemaakt), uit de
  commitberichten op `main`. Klap je een soort open, dan haalt de app per
  commit op wat er veranderde, met de taak erbij; staat die te ver boven de
  wijziging, dan leest ze de versie van het bestand na die commit. Commits van
  Claude of Obsidian telt ze apart, zonder ze te tonen.
- Vaak verplaatst: de app telt hoe vaak een taak, belofte of afspraak al
  verplaatst werd, uit de notities "Verplaatst van … naar …" en uit
  "Verplaatst naar", "Uitgesteld naar" of "Verlengd naar" in de tekst. Vanaf
  drie keer staat "3 keer verplaatst" in de lijst en op Vandaag; het
  detailpaneel toont het altijd, met de vraag of het anders moet. De drempel
  is `VAAK_VERPLAATST` in `app.js`.
- De open taken als lijst, te filteren op categorie (`[cat:: …]` in de taak)
  en op persoon (links naar `mensen/`). Een klik toont de volledige tekst en
  de herkomst.
- Een kalender met de afspraken en de einddatums van taken.
- Een taak afvinken vanuit het detailpaneel. In `taken.md` wordt `- [ ]` dan
  `- [x]`, met `✅ JJJJ-MM-DD` vlak voor `[cat:: …]`. De taak blijft daar staan
  tot `sessie` ze weghaalt; in de app verdwijnt ze meteen. "Ongedaan maken"
  draait het terug.
- Een notitie bij een taak, vanuit het detailpaneel. Ze komt letterlijk als
  ingesprongen regel onder die taak in `taken.md`:
  `- Notitie JJJJ-MM-DD UU:MM, via de app: …`. Bij het weghalen van de taak
  neemt `sessie` de notities mee naar de sessienotitie.

- Een nieuwe taak toevoegen met "+ Taak": tekst, categorie en einddatum zijn
  verplicht. Ze komt onderaan de sectie `## Open` in `taken.md`, letterlijk,
  met "— JJJJ-MM-DD, eigen zeggen, via de app" erachter. `[[naam]]` in de
  tekst koppelt een persoon. "Wacht op" is niet verplicht.

- Snel invoeren in één regel, bovenaan Vandaag en Taken:
  `Paul bellen over de printers #bns @Tom ma`. `#paesmans`, `#bns` of
  `#persoonlijk` (of `#p`, `#b`, `#pe`) is de categorie, `@Naam` op wie je
  wacht (`@Tom-B` als de voornaam twee keer voorkomt), en de woorden op
  het einde de einddatum. Typ je `@`, dan staan eronder de namen uit
  `mensen/` om aan te tikken, met de volledige naam als de voornaam twee keer
  voorkomt. De einddatum: `vandaag`, `morgen`, `overmorgen`, een weekdag
  (`ma`, `maandag`: de eerstvolgende), `21/12`, `21/12/2027`, `volgende week`
  (de maandag erna) of `over 3 dagen`. Een `tegen`, `op` of `voor` vlak ervoor
  valt mee weg. Die tekens en de datum gaan uit de tekst, de rest blijft
  letterlijk. Onder het veld staat wat er weggeschreven wordt; Enter schrijft
  het weg. Ontbreekt de categorie of de einddatum, dan opent "+ Taak",
  ingevuld met wat er al was.

  Begint de regel met `belofte`, `belofte van` of `afspraak`, dan wordt het
  een belofte of een afspraak. `@Naam` is dan de persoon, de datum op het
  einde de einddatum of de dag van de afspraak:
  - `belofte @Jan offerte sturen vr`: jouw belofte aan Jan, tegen vrijdag.
  - `belofte van @Jan prijzen doorsturen`: Jans belofte (`[door:: Jan]`),
    zonder einddatum.
  - `afspraak om 10u ter plaatse @Jan morgen`: een afspraak morgen, met
    " met [[jan-…|Jan]]" achter de tekst.
  Ontbreekt bij een belofte de persoon, of bij een afspraak de datum, dan opent
  het formulier, ingevuld met wat er al was.

- Verplaatsen, altijd met een opmerking: in het detailpaneel van een open
  taak, belofte of afspraak kies je een nieuwe datum en zeg je waarom. Zonder
  opmerking wordt er niet verplaatst. Boven het datumveld staan snelkeuzes,
  gerekend vanaf vandaag: Morgen, Maandag, Over een week, Over twee weken. `[due:: …]` krijgt de nieuwe datum (een
  belofte zonder einddatum krijgt er een op het einde van haar tekst), en
  onderaan het blok komt een notitie:
  `      - Notitie JJJJ-MM-DD UU:MM, via de app: Verplaatst van vrijdag 18/12
  naar dinsdag 22/12: <opmerking letterlijk>`. Zo blijft de oude datum
  leesbaar, beweegt de taak weer, en neemt `sessie` de notitie mee. Het uur
  van een afspraak staat in haar tekst; dat pas je aan met Afspraak bewerken.

- Een taak, belofte of afspraak bewerken, alleen met een opmerking: in het
  detailpaneel, dichtgeklapt onder "Taak bewerken", "Belofte bewerken" of
  "Afspraak bewerken". Je past de tekst aan (bij een afspraak ook het uur en
  met wie, want die staan in de tekst), en bij een taak eventueel de
  categorie, bij een belofte
  wie het beloofde (`[door:: Voornaam]` komt erbij of gaat weg, vlak voor
  `[due:: ]` of op het einde). Alleen wat vóór de herkomst staat (het eerste " — " met een
  datum) wordt vervangen, en opnieuw afgebroken op 80 tekens; de herkomst, de
  regels erna, de velden en de notities blijven letterlijk staan. Onderaan
  komt een notitie: `Bewerkt: <opmerking>`, met daaronder `Was: <oude tekst>`
  en, als die veranderde, `Categorie was: …` of `Beloofd door was: …`. De einddatum verander je met
  Verplaatsen.

- "Ongedaan maken" na verplaatsen, bewerken of verwijderen, ook van een
  notitie of een gedachte: de knop staat in de melding, ook in het
  detailpaneel. De app zet dan het bestand terug zoals het was vóór die
  wijziging, maar alleen als het intussen niet veranderde (in Obsidian, door
  obsidian-git of een andere wijziging in de app). Anders zet ze niets terug
  en zegt ze het. Alleen de laatste wijziging kan terug.

- Wachten op een ander: in het detailpaneel van een taak zet je op wie je
  wacht. In `taken.md` komt dan `[wacht:: Voornaam]` vlak voor `[cat:: …]`;
  "Wacht niet meer" haalt het weg. Aan de tekst van de taak verandert niets.
  De naam telt als persoon bij de taak: in het persoonfilter en in de
  voorbereiding op een afspraak. Een voornaam die twee keer voorkomt in
  `mensen/` koppelt niet; schrijf dan de volledige naam.

- Beloftes: de open vinkjes onder `## Afspraken` in de notities in `mensen/`.
  Ze staan in de lijst onder "Beloftes", met de persoon erbij, en tellen mee
  in de tegels. Afvinken kan in het detailpaneel: `- [ ]` wordt `- [x]`, met
  `✅ JJJJ-MM-DD` vlak voor `[due:: …]` of anders op het einde van de tekst.
  De belofte blijft in de notitie staan; "Ongedaan maken" draait het terug.
  Een notitie bij een belofte kan ook in het detailpaneel, net als bij een
  taak: ze komt letterlijk als ingesprongen regel onder de belofte in de
  notitie van die persoon.
  Een notitie bewerken kan ook, bij een taak, belofte of afspraak: "Bewerken"
  naast haar datum.
  De datum blijft, de nieuwe tekst komt letterlijk in haar plaats, en de oude
  op één regel eronder: `(Bewerkt JJJJ-MM-DD UU:MM. Was: …)`, met " / " waar
  een nieuwe regel stond. Na een tweede bewerking staan er twee zulke regels.
  Een notitie verwijderen kan ook, alleen met een opmerking: "Verwijderen"
  naast haar datum. Ze gaat weg, en onderaan het blok komt een commentaar op
  één regel: `<!-- Notitie JJJJ-MM-DD UU:MM weggehaald JJJJ-MM-DD UU:MM, eigen
  zeggen, via de app: <opmerking>. Was: <tekst> -->`. Obsidian en de app tonen
  het niet; afvinken, bewerken en nieuwe notities werken er gewoon omheen.
- Een nieuwe afspraak toevoegen met "+ Afspraak" in de kalender, op de
  gekozen dag: de tekst (met het uur als je het weet) en de datum zijn
  verplicht. Ze komt letterlijk in `agenda.md`, na de laatste afspraak onder
  `## Wat eraan komt`, met "— JJJJ-MM-DD, eigen zeggen, via de app" en
  `[due:: …]`. Kies je bij "Met wie" een persoon die nog niet als link in de
  tekst staat, dan komt " met [[bestand|Voornaam]]" achter de tekst, zodat de
  voorbereiding werkt.
- Een afspraak afvinken in het detailpaneel, als ze gedaan is of niet
  doorgaat: `- [ ]` wordt `- [x]`, met `✅ JJJJ-MM-DD` vlak voor `[due:: …]`.
  Ze verdwijnt uit de kalender en blijft in `agenda.md` staan tot Claude ze
  bij `nalopen` weghaalt. "Ongedaan maken" draait het terug.
- Een taak, afspraak of belofte verwijderen, alleen met een opmerking:
  onderaan het detailpaneel, dichtgeklapt onder "Taak verwijderen",
  "Afspraak verwijderen" of "Belofte verwijderen". Het blok gaat uit de lijst
  (onder `## Open` in `taken.md`, in `agenda.md`, of onder `## Afspraken` in
  de notitie van die persoon) en komt letterlijk in een
  commentaar, zoals de kluis dat zelf doet, vlak onder de vinkjes van die
  sectie en boven de oudere commentaren:
  `<!-- Op JJJJ-MM-DD UU:MM weggehaald, eigen zeggen, via de app: <opmerking>`,
  dan "Wat er stond:" en het blok, ingesprongen. Een `-->` in de tekst wordt
  met andere streepjes geschreven, anders sluit het commentaar te vroeg. Er
  is ook "Ongedaan maken" (zie hieronder); wat er stond, blijft anders in het
  commentaar. Uit
  `taken.md` neemt `sessie` het commentaar mee naar de sessienotitie. Een
  nieuwe taak, afspraak of belofte komt na het laatste vinkje, boven zulke
  commentaren.
- Een notitie bij een afspraak, ook vanuit het detailpaneel. Ze komt
  letterlijk als ingesprongen regel onder de afspraak in `agenda.md`.
- Een nieuwe belofte toevoegen met "+ Belofte", of vanuit de voorbereiding op
  een afspraak: persoon, wie het beloofde, de tekst, en een einddatum als die
  er is. Ze komt letterlijk onderaan `## Afspraken` in de notitie van die
  persoon, met "— JJJJ-MM-DD, eigen zeggen, via de app", `[door:: Voornaam]`
  als de ander het beloofde, en `[due:: …]` als er een einddatum is. Een leeg
  vinkje uit het sjabloon wordt vervangen. Heeft de notitie nog geen
  `## Afspraken`, dan komt die vlak voor `## Waarnemingen`.
  Een belofte van de ander heeft `[door:: Voornaam]`; zonder dat veld is ze
  van jou. Beloftes met een einddatum staan ook in de kalender.
- Afspraken naar Outlook of Apple Agenda: "In mijn agenda" in het
  detailpaneel van een afspraak maakt een `.ics`-bestand; open het en je
  agenda vraagt of het erbij mag. "Alle komende afspraken naar mijn agenda"
  onder de kalender doet hetzelfde voor alles vanaf vandaag. Het uur komt uit
  de tekst ("om 14u", "10u30", "14:30", "van 10 tot 12 uur"), in de tijdzone
  van Brussel; zonder uur wordt het een afspraak voor de hele dag, zonder
  einduur duurt ze een uur. Er zit een herinnering in: een kwartier vooraf,
  of om 8 uur 's ochtends bij een afspraak voor de hele dag
  (`HERINNER_MINUTEN` en `HERINNER_UUR_HELE_DAG` in `app.js`). Een afspraak houdt dezelfde UID zolang haar eerste
  regel niet verandert, zodat ze opnieuw inlezen ze bijwerkt. Het gaat één
  richting op en niet vanzelf: een agenda die zichzelf bijwerkt, zou een
  openbaar adres met de afspraken nodig hebben, en de kluis is privé.
- Nabellen: bij een open belofte van een ander (`[door:: …]`) staat
  "Nabellen" bovenaan het detailpaneel, in het rood als ze over datum is. Het
  opent "+ Taak", ingevuld met "[[persoon|Voornaam]] aanspreken over de
  belofte: <de belofte, letterlijk>" en morgen als einddatum. De categorie kies
  je zelf; pas daarna wordt er iets weggeschreven.
- Een tabblad BNS met `paesmans/bns-werklijst.md`, per kopje open te klappen.
  Alleen lezen; *Afgerond* blijft weg. Een punt met `[due:: JJJJ-MM-DD]`
  staat ook in de kalender, in de kleur van BNS.

- BNS in de voorbereiding: gaat een afspraak over BNS (ze noemt "BNS", of ze
  linkt naar iemand met `bedrijf: BNS…` in zijn notitie, zoals Bram), dan
  staan in de voorbereiding ook de open punten met een datum uit de
  werklijst, de vroegste eerst (hoogstens tien), met een link naar het
  tabblad BNS.
- Vragen aan iemand: de vinkjes onder `## Vragen` in de notitie van die
  persoon in `mensen/`. Ze staan in de voorbereiding op een afspraak met die
  persoon, met een veld "Vraag aan …" om er een toe te voegen. Ook snel
  invoeren kan: `vraag @Jan komt de levering vrijdag?`; daar blijft
  alles behalve `@Jan` letterlijk staan, ook een datum op het einde. Een vraag
  komt onderaan `## Vragen`, met "— JJJJ-MM-DD, eigen zeggen, via de app"; is
  die sectie er nog niet, dan komt ze vlak voor `## Waarnemingen`. Tik op een
  vraag om ze te beantwoorden: het antwoord (niet verplicht) komt letterlijk
  als notitie "Antwoord: …" eronder, en de vraag wordt `- [x]` met
  `✅ JJJJ-MM-DD`. Bewerken, verwijderen en notities werken zoals bij een
  belofte; verplaatsen niet, want een vraag heeft geen datum.
- Herhalende taken: `[elke:: week]` op een taak (ook `dag`, `werkdag`,
  `2 weken`, `maand`, `kwartaal` of `jaar`), vlak voor `[cat:: ]`. Je zet het
  bij "+ Taak" (Herhaalt) of met "Taak bewerken". Vink je zo'n taak af, dan
  komt dezelfde taak er in dezelfde wijziging opnieuw bij: dezelfde tekst,
  categorie, wacht en herhaling, met de volgende einddatum (de oude plus de
  herhaling, tot ze na vandaag ligt) en de herkomst van vandaag. "Ongedaan
  maken" zet beide terug.
- Een notitie voor iemand nieuw: "+ Persoon" naast "+ Belofte", of
  "+ Notitie voor iemand nieuw" bovenaan het detailpaneel van een taak of
  afspraak. Volledige naam verplicht, bedrijf en rol niet. De app maakt
  `mensen/voornaam-achternaam.md` uit `sjablonen/persoon.md` (`{{title}}`
  wordt de naam, `{{date:…}}` de datum van vandaag), met onder de kop
  "Aangemaakt in de app — JJJJ-MM-DD, eigen zeggen, via de app." Een notitie
  die al bestaat, wordt nooit overschreven. Kwam je van een taak of afspraak
  en staat de naam erin, dan wordt ze meteen gekoppeld.
- Een melding in de inbox: elke nieuwe taak, afspraak, belofte of vraag uit
  de app krijgt ook een regel onder `## Na te kijken` in
  `inbox/nieuw-uit-de-app.md`: wanneer, wat, in welk bestand en de tekst. Het
  bestand komt er vanzelf als het er nog niet is. Claude kijkt die regels een
  of twee keer per dag na met de skill `app-nakijken` in de kluis: namen
  koppelen, twijfels noteren, en de regel weghalen. Zonder bereik wacht de
  melding mee; lukt ze om een andere reden niet, dan is wat je toevoegde toch
  bewaard. De terugblik telt deze meldingen niet.
- Twijfels oplossen: wat `app-nakijken` niet zeker wist, staat onder
  `## Twijfels` in `inbox/nieuw-uit-de-app.md`, in de vorm
  `- datum · soort · bestand · tekst · naam · kandidaten`. Bovenaan Vandaag
  staat dan "Na te kijken uit de app", met per twijfel een knop: "Tom is Tom
  Beta" (koppelen), "Notitie voor Lies" (een nieuwe notitie, daarna
  gekoppeld), "Taak openen" (als er een categorie of einddatum ontbreekt), of
  "Laat zo". Daarna haalt de app de twijfel weg, en ook de andere twijfels
  over dezelfde naam in hetzelfde item. Een twijfel in gewone woorden heeft
  alleen "Laat zo".
- Namen koppelen aan `mensen/`: een naam die bij precies één notitie hoort
  (de volledige naam, een alias, of de voornaam als niemand anders hem heeft),
  met een hoofdletter en als los woord, wordt een link. "Bram" wordt
  `[[bram-claes|Bram]]`; wat je leest, verandert niet. Dat gebeurt
  vanzelf bij een nieuwe taak of afspraak (het voorbeeld onder de snelle
  regel zegt "koppelt Bram"). Bij een bestaande taak of afspraak met zo'n
  naam zonder link staat bovenaan het detailpaneel "Koppelen aan Bram";
  dat zet de link op de eerste plek waar de naam staat, met "Ongedaan maken".
  Een voornaam die twee keer voorkomt, koppelt niet: schrijf dan de
  volledige naam. Pas met een link toont de voorbereiding op een afspraak de
  taken bij die persoon.
- Na een afspraak: bovenaan Vandaag staan de afspraken van de voorbije zeven
  dagen die nog open zijn, en die van vandaag waarvan het uur voorbij is (als
  er een uur in de tekst staat). Per afspraak: "Belofte bij …" voor elke
  gelinkte persoon, "… vragen beantwoorden" als er open vragen aan die
  persoon zijn, "Hoe was het?" (een gedachte die begint met de afspraak; die
  gaat via `verwerken` naar het dagboek) en "Afvinken". Ze blijft staan tot je
  ze afvinkt.
- Voorbereiding op een afspraak: tik in de kalender op een afspraak die naar
  iemand in `mensen/` linkt. Je ziet de open vragen en beloftes bij die persoon (met
  "door …" als er `[door:: …]` bij staat), de open taken die naar hem of haar
  linken, en wanneer die persoon laatst voorkwam:
  - in een opname: het veld `met:` van de nieuwste 15 in `inbox/opnames/`,
    via een link, de volledige naam, een alias, of de voornaam als niemand
    anders in `mensen/` die voornaam heeft;
  - in het dagboek: de nieuwste 30 dagnotities, alleen via een link.
  Die bestanden worden pas gelezen als je op de afspraak tikt.

- Een gedachte vastleggen met "Gedachte" (✎ op de gsm) bovenaan. Ze komt
  letterlijk onderaan `inbox/gedachten.md`, onder `## JJJJ-MM-DD UU:MM`. Daar
  blijft ze tot `verwerken` op de computer: Claude legt ze voor, wijst aan wat
  verkeerd verstaan lijkt, en zet ze na zijn bevestiging in de dagnotitie van
  die dag onder `## Hersenspinsels`. Zo komt er geen dicteerfout in het
  dagboek, dat nooit herschreven wordt. Dicteren kan met de microfoon van het
  toetsenbord. Wat je typt blijft op het toestel bewaard tot het weggeschreven
  is. Zonder bereik gaat de gedachte in de wachtrij, met het uur waarop je ze
  bewaarde, en wordt ze vanzelf weggeschreven zodra er bereik is. Tot dan
  staat ze bovenaan "Nog niet verwerkt" met "wacht op bereik", zonder
  Bewerken of Verwijderen; weggooien kan in de balk bovenaan. Ze komt niet in
  de lijsten of het zoeken, en ook niet in het dagboek: alleen in
  `inbox/gedachten.md`, zoals met bereik.

  Onder het veld staan de gedachten die nog niet verwerkt zijn, nieuwste
  eerst, met "Bewerken". Bewerken kan alleen met een opmerking: het uur blijft,
  de nieuwe tekst komt letterlijk in de plaats van de oude, en eronder komt
  een commentaar op één regel:
  `<!-- Bewerkt JJJJ-MM-DD UU:MM, eigen zeggen, via de app: <opmerking>. Was: <oude tekst> -->`.
  Bij `verwerken` ziet Claude het, maar het gaat niet naar het dagboek.
  "Verwijderen" kan ook alleen met een opmerking: de gedachte gaat weg, en
  boven de eerste gedachte komt een commentaar
  `<!-- Gedachte van JJJJ-MM-DD UU:MM weggehaald …, eigen zeggen, via de app: <opmerking>. Was: … -->`,
  met de commentaren van eerdere bewerkingen eronder. `verwerken` toont het
  nog één keer en haalt het dan weg.

`dossiers/` en `paesmans/` hebben geen vinkjes; daar valt nog niets te lezen.

- Op de gsm, en op een iPhone in het bijzonder: velden in 16px, zodat Safari
  niet inzoomt bij het typen; knoppen groot genoeg voor een duim; en de balk
  wijkt voor de notch als je de app vanaf het beginscherm opent (Safari →
  Deel → Zet op beginscherm).

## Meer dan één repo

Een toestel kan naast de eigen kluis ook gedeelde repo's lezen, zoals een
gedeelde agenda met iemand anders. Een toestel kan ook alleen een gedeelde
repo lezen, zonder eigen kluis.

- Welke repo's, zoekt de app zelf bij de sleutel: ze vraagt GitHub welke
  repo's die mag lezen en beschrijven, en kijkt wat erin staat. Een repo met
  `mensen/` en `taken.md` is de eigen kluis; een repo met `agenda.md` of
  `taken.md` en zonder `mensen/` is een gedeelde repo. Alleen privé-repo's
  tellen. De eerste eigen kluis telt; een tweede leest de app niet. Vindt ze
  niets, of is er geen bereik, dan leest ze `Het-BS/Copain`, zoals vroeger.
- Wat gevonden is, blijft op het toestel. Onderaan staat wat het leest, met
  "Opnieuw zoeken" (als de sleutel er een repo bij kreeg) en "Zelf invullen"
  (als zoeken ze niet vindt). Een nieuwe sleutel plakken zoekt opnieuw;
  "Sleutel vergeten" wist ook dit.
- Bij het openen leest één aanvraag alles: de eigen kluis en `taken.md` en
  `agenda.md` van elke gedeelde repo. Een bestand dat er niet is, is leeg.
  Lukt een gedeelde repo niet, dan zegt de app het bovenaan en toont ze de
  rest; in de kopie op het toestel staat ze dan ook niet meer.
- Taken en afspraken uit een gedeelde repo staan gewoon in de lijsten, de
  kalender en op Vandaag, met "Samen" erbij. Afvinken, verplaatsen,
  bewerken, verwijderen, notities en de wachtrij zonder bereik werken er net
  zo, in die repo.
- Iets nieuws: bij "+ Taak" en "+ Afspraak" staat "Waar" (de eigen kluis of
  de gedeelde repo), en bij snel invoeren zet `#samen` het in de gedeelde
  repo. Zonder eigen kluis komt alles in de gedeelde repo. In een gedeelde
  repo kies je geen categorie: een taak krijgt altijd `[cat:: Samen]`. Bij
  snel invoeren kies je er altijd zelf of het een taak is (de datum op het
  einde is dan de einddatum) of een afspraak (de dag zelf), met twee knoppen;
  "taak …" of "afspraak …" vooraan zegt het meteen. Wat in een
  gedeelde repo komt, blijft helemaal letterlijk: geen links naar `mensen/`
  (die staan niet bij de ander), geen "Koppelen aan …", en geen melding in de
  inbox van de eigen kluis.
- Zonder eigen kluis zijn er geen tabblad BNS en geen knop Gedachte; zoeken
  in `sessies/` en de terugblik slaan ze over.

## Sleutel

Elk toestel krijgt een eigen fijnmazige GitHub-sleutel, zodat je er één kunt
intrekken zonder de andere te raken.

1. GitHub → Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token.
2. Repository access: alleen `Het-BS/Copain`, en de gedeelde repo als dat
   toestel die ook leest. Een toestel van iemand anders krijgt alleen de
   gedeelde repo.
3. Permissions → Contents: *Read and write*, anders kan de app niet afvinken.
4. Plak de sleutel één keer in de app. Hij wordt alleen op dat toestel
   bewaard, in de browser. "Sleutel vergeten op dit toestel" haalt hem weg.
5. Vul bij het plakken ook in wanneer hij vervalt (GitHub toont het bij de
   sleutel). Een week vooraf staat er bovenaan een waarschuwing, met
   "plak ze hier" voor de nieuwe. Onderaan de app staat de datum, met
   "Wijzigen" (of "Invullen" voor een sleutel van vroeger) en "Nieuwe sleutel
   plakken". Een nieuwe sleutel plakken houdt de kopie en wat wacht; alleen
   "Sleutel vergeten" wist alles (zie "Openen zonder bereik"). Geeft GitHub de vervaldatum zelf mee in zijn
   antwoorden en mag de browser die lezen, dan vult de app ze zelf in en wint
   die van GitHub. De drempel is `VERVAL_WAARSCHUW` in `app.js`.

## Zo is hij gebouwd

Drie bestanden, geen bouwstap, geen bibliotheken: `index.html`, `stijl.css`,
`app.js`. Lokaal bekijken kan met `python3 -m http.server`.

Daarnaast `sw.js`, de service worker. Die bewaart alleen de app zelf: de
pagina (met bereik altijd eerst vers van GitHub Pages), `app.js` en
`stijl.css` met hun `?v=` (van elk alleen de nieuwste), en het icoon. Wat er
in de kluis staat, gaat er nooit door. De kopie van de kluis (`taken.md`,
`agenda.md`, `mensen/`, de werklijst en de meldingen) bewaart `app.js` in de
opslag van de browser, op het toestel, net als de sleutel.

Alle schrijfwerk in de kluis gaat door één functie, `wijzigBestand` in
`app.js`: het bestand vers lezen, aanpassen en terugschrijven met de versie
die gelezen werd. Schreef iemand anders er net tussendoor (Obsidian,
obsidian-git, een ander toestel), dan begint ze opnieuw vanaf de nieuwe
versie, tot drie keer, met een korte pauze. Een nieuwe notitie in `mensen/`
gaat er ook door, maar overschrijft nooit een bestaande.

Een Content-Security-Policy in `index.html` laat alleen de eigen scripts,
stijlen en beelden toe, en alleen verbinding met `api.github.com`. Mocht er
ooit tekst uit de kluis als code uitgevoerd worden, dan kan die de sleutel
nergens heen sturen. Een nieuwe bron (een lettertype, een andere API) moet
daar eerst bij.

`testen.js` test wat de app in de kluis schrijft: `node testen.js`. Het laadt
`app.js` zonder browser, met "vandaag" vast op 19 december 2026, en gebruikt
alleen verzonnen voorbeelden.

Het icoon, een oven in één beige vlak op het blauw, staat in `icoon.svg` voor de browser. De
gsm krijgt `icoon-180.png` (iPhone) en `icoon-192.png` (Android), getekend
uit dezelfde SVG. Pas je de SVG aan, maak dan ook de twee PNG's opnieuw.
