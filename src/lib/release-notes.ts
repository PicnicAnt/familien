/**
 * What is new in the app, newest first: one entry per day, written for the family (the git
 * history has every detail). Add new changes to the top, and keep the day's summary current.
 */
export type ReleaseNote = {
  /** "2026-12-17" */
  date: string;
  /** A few keywords for the day, shown while its entry is folded. Update it with the items. */
  summary: string;
  items: string[];
};

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    date: "2026-12-19",
    summary: "5 forslag til en ret",
    items: [
      "Madplan: “Foreslå ret” viser nu 5 forslag, det mest relevante øverst – også “Foreslå retter” for hele ugen, med 5 til hver tom dag. Tryk på det, du vil have, så findes opskriften.",
    ],
  },
  {
    date: "2026-12-18",
    summary: "Inventar, træstamme-spil, højder og farver, prompts i Dokumentation, tale på lister, søgning i Opskrifter",
    items: [
      "Alle steder der kan foldes ud og sammen (madplanens dage, Afkrydset, familiens personer, release notes, dokumentation …), glider de nu hurtigt op og i. Hvor flere hører sammen (madplanens dage, familiens personer og deres punkter, release notes, dokumentation), er kun én åben ad gangen.",
      "Træstamme-spillet: pointene starter forfra, når en person rammer jorden, og vises øverst på skærmen.",
      "Familien: under hver person går en streg ned fra navnet som på madplanen, med to sammenklappede punkter: Madpræferencer og Figuren i græsset. Knapperne har ingen baggrund mere.",
      "Familien: der er ingen Gem-knap længere – ændringer gemmes af sig selv lige efter, man har rettet dem.",
      "Familien: personerne står tæt i ét kort, ligesom på dokumentationssiden.",
      "Familien: hver persons farve kan ændres på familiesiden – vælg blandt faste farver eller en helt anden. Farve, højde, aktiviteter og udseende ligger under hver person i et sammenklappet punkt, “Figuren i græsset”.",
      "Engen: en træstamme ligger i græsset, og det er et spil. Sving eller kast stammen mod familien: hvert slag giver lige så mange point, som personen er ramt i træk uden at røre jorden. Rekorden gemmes. Personerne kan ikke længere samles op, kun stammen.",
      "Familien: hver person har en højde (Emilie 170 cm, Martin 180, Birka 160, Erik 130, Ronja 110), som kan rettes på familiesiden. Figurerne i græsset er så store som deres højde.",
      "Ønskeseddel: under “Afkrydset” står fortryd-pilen og teksten nu på linje med ønskerne ovenfor, og søg- og link-knapperne er lige så brede som fortryd-pilen.",
      "Lister: mikrofonen sidder ved “Rediger” (Rediger | mikrofon), og knapperne under feltet fylder hele bredden på telefonen, ligesom på ønskesedlen.",
      "Release notes: hver dag kan foldes sammen; den nyeste er åben, og de andre viser et par stikord.",
      "Engen: træk i familien nederst på skærmen, og kast dem rundt. De flyver, hopper fra kanterne og ruller, til de lander og går videre. De støder ind i hinanden og vælter dem, de rammer.",
      "Dokumentation: hver AI-funktion viser nu de prompts, den sender til Claude, og hvad der sendes med.",
      "Inventar: Scan skriver sodavand med mærke, fx “Pepsi Max” eller “Coca-Cola”, og kun “Sodavand”, hvis mærket ikke kan ses.",
      "Madplan: “Foreslå ret” viser ikke ingredienser, før opskriften er fundet; Claude bruger ikke tid på at gætte dem først.",
      "Madplan: efter “Foreslå ret” står der “Finder opskrift…”, mens opskriften findes, i stedet for at “Automatisk” arbejder af sig selv.",
      "Madplan og Opskrifter: Foreslå ret og Find opskrift tager hensyn til Inventar. Forslagene bruger gerne det, I har, og søgningen på Opskrifter viser “Har x af y” og sætter de opskrifter først, I har flest ingredienser til.",
      "Madplan: et ikon-link til Inventar står til højre for “Læg … på indkøbslisten”.",
      "Inventar: varer fra et billede får emojis med det samme, og listen har “Sortér | Efter butik” ligesom indkøbslisten, så den får emojis og samler lignende varer.",
      "Lister: en ny slags liste, Inventar, over det I har derhjemme. Tilføj varer selv, med tale, eller tag et billede af køleskabet eller skabet med “Scan”. Hak en vare af, når den er brugt op.",
      "Madplan: ingredienser, der står på Inventar, er mærket “Har vi” og er ikke valgt til indkøbslisten.",
      "Lister: en mikrofon i rækken af knapper under feltet. Sig fx “tilføj mælk og fjern bananerne”, og tryk “Gem”.",
      "Ret med tale (lister, opskrifter og Lav mad): når du trykker “Gem”, vises rettelsen med det samme. Fejler det at gemme, rulles den tilbage, og du får besked.",
      "Opskrifter: et søgefelt finder opskrifter på ret, beskrivelse eller ingredienser; de bedste træffere står øverst.",
      "Madplan: “Find opskrift” ved en ret uden opskrift åbner Opskrifter med en søgning på retten.",
      "Madplan: på en tom dag står “Foreslå ret” til højre for feltet, og nedenunder kun “Vælg opskrift” (og tiden).",
    ],
  },
  {
    date: "2026-12-17",
    summary: "Opskrifter i appen, timere der ringer, enklere madplan, forbrugsgraf, temperatur på himlen",
    items: [
      "Lav mad: timer-beskeden på telefonen ringer og vibrerer igen hvert 12. sekund (op til 1 minut), indtil du trykker på den eller swiper den væk. Den nævner trinnet, og et tryk åbner Lav mad ved netop det trin.",
      "Lav mad: timeren står nu nederst i trinnet i stedet for til højre, så teksten får hele bredden.",
      "Madplan: en begivenhed med “ferie” i navnet (fx “Emilie juleferie”) fremhæves ikke længere, som om man ikke spiser hjemme.",
      "Madplan: opskriften åbner altid i appen; kilden (fx valdemarsro.dk) linkes kun nederst på opskriftens side, ikke i Lav mad. Knappen ved en valgt opskrift hedder nu “Vælg ny opskrift”. Dage, der linkede til en hjemmeside, er flyttet til gemte opskrifter.",
      "Madplan: knappen “Nyt forslag” (pilene) er fjernet. Ryd retten med krydset og tryk “Foreslå ret”, eller vælg “Automatisk” ved en opskrift.",
      "Madplan: uden opskrift er der i bunden “Find opskrift | Automatisk”: vælg selv blandt opskrifterne, eller lad Claude finde en til retten. Er der ingen ret endnu, står “Foreslå ret” også der.",
      "Madplan: beskrivelsen af retten vises igen, og når en opskrift er valgt, er ingredienserne foldet ud.",
      "Madplan: når en dag har en opskrift, er der to knapper i bunden: “Vælg opskrift” (vælg en anden blandt opskrifterne) og “Automatisk” (Claude foreslår en ny ret).",
      "Opskrifter: alle opskrifter, der findes til madplanen, gemmes nu selv under Opskrifter, og dagen linker til dem (så Lav mad altid kan åbnes). “Gem opskrift”-bogmærket er væk. Find opskrift og Foreslå retter bruger kun opskrifter med stjerner.",
      "Madplan: hver dag er enklere. Rettens navn fylder hele bredden. Når der er en opskrift, er navnet (med et bog-ikon) selv linket til den, med “Vælg ny” under. Beskrivelsen, opskriftens trin og Lav mad vises ikke længere på madplanen; de findes på opskriften. Ingredienserne foldes ud med et tryk.",
      "Madplan: ved retten står opskriften (et link til den) med “Vælg ny” under. Uden opskrift står “Find opskrift”. Begge åbner Opskrifter, hvor du kan vælge en gemt opskrift eller lade Claude finde en på nettet.",
      "Madplan: “Vælg opskrift” til højre for rettens navn åbner Opskrifter, hvor “Vælg” sætter opskriften på dagen og går tilbage til madplanen. Rettens navn har et lille kryds til at rydde dagen (den spørger kun først, hvis der er fundet en opskrift). Menuen med hvem der spiser med åbner opad, når der ikke er plads nedenunder.",
      "Madplan: knapperne er ryddet op. Opskrifter og Madpræferencer er ikoner ved titlen. I hver dag er Lav mad den store knap med Nyt forslag, Find opskrift (i regnbuefarver) og Gem opskrift som ikoner ved siden af. Tiden står sammen med “Foreslå ret” og vises kun, før der er en ret.",
      "Madplan: “Gem opskrift” (bogmærket) åbner opskriften, når den er gemt.",
      "Opskrifter: opret og rediger opskrifter i appen. Med mikrofonen ved opskriftens titel eller “Ret med tale” under Rediger siger du, hvad der skal ændres (fx “brug 500 g oksekød og drop baconen”), og Claude retter opskriften. Mikrofonen er også i Lav mad, øverst til højre, så du kan rette undervejs. Beskeden om, hvad der er rettet, har Gem og Annuller. Nye ingredienser får en emoji. Egne opskrifter kan bruges i madplanen som dem fra nettet.",
      "Lav mad: når en timer er gået, kommer der en besked på telefonen, også med skærmen slukket.",
      "Opskrifter: se hvor mange personer en opskrift er til, og vælg flere eller færre med − og +. Mængderne af ingredienser regnes om, også i Madplan og Lav mad.",
      "Madplan: dagene står samlet i ét kort og kan foldes sammen. Kun i dag er foldet ud fra start, og de andre dage viser retten under datoen.",
      "Lav mad: grader i et trin vises tydeligt (200 °C), og en tid i et trin (“30 minutter”) får en stor timer til højre i trinets felt. En cirkel viser, hvor langt den er, og tiden der er tilbage står under. Den kan sættes på pause og nulstilles, og den ringer og vibrerer, når tiden er gået. Åbner du en ret, der er i gang, starter siden ved det næste trin.",
      "Sider, du lige har set, åbner med det samme igen: før blev de hentet forfra efter hvert sideskift. Er appen væk fra skærmen i over et halvt minut, hentes siden frisk, når du kommer tilbage. Lister, Oversigtens indkøbskort og antallet på Lister viser stadig ændringer fra andre telefoner med det samme.",
      "Indstillinger i toppen samler Forbrug, Release notes og Dokumentation. I Dokumentation kan hver del foldes ud, og AI-funktionerne har regnbuestjernen.",
      "Forbrug: træk hen over grafen for at se, hvad en periode kostede i alt, pr. dag og pr. funktion.",
      "Himlen får en svag farve efter temperaturen: varmere over 0 grader, koldere under. Temperaturen kan simuleres fra vejret, fra -20 til 35 grader.",
      "Delte ønskesedler viser ikke længere cirkler foran ønskerne.",
    ],
  },
  {
    date: "2026-12-16",
    summary: "Opskrifter, Lav mad, ønskesedler, Claude-forbrug, familien på engen",
    items: [
      "Ny side: Opskrifter. Gem en ret fra madplanen med bogmærket, læs ingredienser og fremgangsmåde, giv 1–5 stjerner og brug “Lav mad”.",
      "Find opskrift bruger en gemt opskrift, når retten er den samme, også under et andet navn (“Flæskesteg” finder “Flæskesteg med brunede kartofler…”). En ret uden beskrivelse får en fra opskriften.",
      "Foreslå retter foretrækker opskrifter med mange stjerner, springer dem med 1–2 stjerner over og foreslår ikke retter fra de sidste to uger.",
      "Find opskrift og Foreslå retter er blevet meget billigere: fra ca. 45 og 31 cent til ca. 1,5 og 5 cent.",
      "Madplan: “Lav mad” viser trin for trin i stor skrift. Feltet “Opskrift” vises kun, når opskriften har trin.",
      "Ønskeseddel er en ny listetype: del den med et link (“Del”), og andre kan reservere ønsker uden at I ser hvem, før I trykker “Reservationer”.",
      "Ønskeseddel: “Find side” finder den billigste butik på PriceRunner med mindst 3,5 stjerner på Trustpilot, og tjekker at siden findes. Er ønsket for uklart, linker den til PriceRunners søgning og siger det.",
      "Ønskeseddel: “Scan” læser en ønskeseddel fra et billede.",
      "Ønskeseddel: et link, du selv indtaster, får butikkens kendte Trustpilot-score og prisen fra siden.",
      "Ønskeseddel: knapperne står på én linje og fylder bredden på telefonen.",
      "Indkøb: afkrydsede varer står efter, hvor ofte de købes.",
      "Lister: en “Lister”-knap først i rækken, “Sortér” med håndtag, og “Efter butik” på indkøbslister.",
      "Ny side: Claude-forbrug med pris pr. funktion, månedsgraf med prognose og hvad der er tilbage af saldoen.",
      "Familien går på en stribe græs nederst på hver side, med vejret på engen. Familiesiden styrer, hvad de laver, og hvordan de ser ud.",
      "AI-knapper har regnbue-ikon og en roterende regnbuekant, mens de arbejder. Et tryk stopper dem.",
      "Tryk på vejret for at prøve himlen på andre tider og i andet vejr.",
      "Bedre kontrast på dagshimlen: knapper direkte på himlen er mørkt glas.",
    ],
  },
  {
    date: "2026-12-15",
    summary: "Nattehimmel",
    items: ["En animeret nattehimmel efter kl. 22, og en lysere dagshimmel."],
  },
  {
    date: "2026-12-14",
    summary: "Kalender, nattehimmel, app på telefonen, “Mangler vi?”, tilbud i Aabybro",
    items: [
      "Kalender: familiens fælles Google-kalender, og dagens aftaler på madplanen.",
      "Nattehimmel: et mørkt tema med en himmel, der følger tiden og vejret.",
      "Appen kan installeres på telefonen, og Indkøb er i menuen.",
      "“Mangler vi?” foreslår det, I plejer at købe på denne tid.",
      "Afkrydsede varer viser, hvor mange dage de er købt.",
      "Lister kan vises i menuen med eget ikon, og redigeres under “Rediger”.",
      "Madplan: hvem er hjemme, tilberedningstid, ingredienser som liste med emojis, og opskriften kan læses i appen.",
      "Tilbud: alle butikker i Aabybro, filtrér på dato og avis, se rabatter og sortér efter “Ofte købt”. Hver butik har sit eget ikon.",
      "Indkøb: “Vis tilbud” foreslår den butik, hvor I sparer mest.",
      "Siderne åbner med det samme og henter nyt i baggrunden.",
    ],
  },
  {
    date: "2026-12-13",
    summary: "Første udgave: lister, tilbud, madplan og familien",
    items: [
      "Familien er født: Google-login, indkøbslister og huskelister.",
      "“Sortér efter butik” sætter varerne i butikkens rækkefølge og giver dem emojis.",
      "Forslag fra tidligere varer, mens du skriver.",
      "Tilbud: ugens tilbud fra Rema 1000, Netto, 365discount og Meny.",
      "Familiemedlemmer med madpræferencer.",
      "Madplan: forslag til aftensmad ud fra tilbud og præferencer, med opskrift og ingredienser.",
    ],
  },
];
