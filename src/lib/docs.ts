import { GROCERY_SECTIONS, GROCERY_SECTION_LABELS } from "@/lib/grocery-sections";
import type { AiFeature } from "@/lib/ai-usage";
import type { DependencyId } from "@/lib/docs-dependencies";

/**
 * The documentation page's content: how the app's main flows work, above all the ones that ask
 * Claude. Each AI feature has the key it is logged under in ai_usage, so Forbrug can link to
 * it (/settings/docs#find-shop). Keep it in step with the code when a flow changes.
 */
export type AiFlowDoc = {
  feature: AiFeature;
  title: string;
  /** Where it is in the app. */
  where: string;
  trigger: string;
  model: string;
  tools?: string;
  steps: string[];
  saved?: string;
  /** Services and packages it needs besides Claude (docs-dependencies.ts). */
  uses?: DependencyId[];
  notInUse?: boolean;
};

export type FlowDoc = { id: string; title: string; text: string[]; uses?: DependencyId[] };

export const AI_FLOWS: AiFlowDoc[] = [
  {
    feature: "suggest-meals",
    uses: ["tjek"],
    title: "Foreslå retter",
    where: "Madplan",
    trigger: "du trykker “Foreslå retter” for ugen, “Foreslå ret” på en tom dag eller “Automatisk” ved en valgt opskrift.",
    model: "Sonnet 5.5",
    steps: [
      "Serveren samler ugens tilbud, der kan bruges til aftensmad (se “Tilbud til aftensmad”), familiens madpræferencer, hvem der er hjemme hver dag, og hvor lang tid der er til at lave mad.",
      "Gemte opskrifter med 3 stjerner eller flere (eller ingen) må gerne foreslås, helst dem med flest stjerner. Opskrifter med 1–2 stjerner må ikke.",
      "Retter, I har fået eller har planlagt de sidste 14 dage, må ikke foreslås. Gemte opskrifter fra de dage tages ud på forhånd.",
      "Varerne på Inventar (det, I har derhjemme) kommer med, og Claude vælger gerne retter, der bruger nogle af dem, især friske varer.",
      "Claude giver 5 forskellige retter til hver dag i ét svar, rangeret med den bedste først, hver med én kort sætning og ingen ingredienser. Den samme ret bruges ikke på to dage.",
      "Forslag, der gentager en ret fra de 14 dage (også skrevet lidt anderledes) eller en anden dags forslag, sorteres fra.",
      "Forslagene vises på dagen (en sammenfoldet dag viser “✨ 5 forslag – vælg en”), og intet gemmes, før du trykker på et. Så gemmes retten, og dens opskrift findes med det samme (se “Find opskrift”); ingredienserne kommer fra den. Imens står der “Finder opskrift…”.",
    ],
    saved: "Den ret, du vælger, og bagefter opskriftens ingredienser.",
  },
  {
    feature: "find-recipe",
    uses: ["websider", "tjek"],
    title: "Find opskrift",
    where: "Madplanen (“Find opskrift” ved en ret uden opskrift, og af sig selv, når du har valgt et af Claudes forslag), og Opskrifter, når du kommer fra søgeknappen i rettens felt på madplanen (eller trykker Enter i feltet)",
    trigger: "du trykker “Find opskrift” ved en ret på madplanen, “Tøm køleskabet” ved en dag uden opskrift, globussen (“Find opskrift på nettet”) i søgefeltet på Opskrifter, eller indsætter et link til en opskrift i søgefeltet på Opskrifter.",
    model: "Haiku 5.5",
    tools: "websøgning (højst 2 søgninger, 3 med globussen)",
    steps: [
      "På Opskrifter er søgningen i appen selv (ingen AI): af lige gode træf kommer de opskrifter først, som I har flest ingredienser til på Inventar, og kortet viser “Har x af y”.",
      "Først gemte opskrifter med stjerner (dem uden stjerner springes over): har en af dem de samme ord (fx “spaghetti kødsovs” og “Spaghetti med kødsovs”), eller er retten ét ord, som en gemt opskrift starter med (“Flæskesteg”), bruges den. Det er gratis.",
      "Ellers vurderer Haiku, om retten er en af de gemte under et andet navn (“spagetti bolognese”). Tilbehør gør ikke en ret til en anden. Det koster ca. 0,01 cent.",
      "Er der ingen gemt opskrift (eller du bad om en anden), søger Haiku på nettet efter opskriftssider. Kun adresser fra søgeresultaterne bruges. Haiku får varerne på Inventar med, og af lige gode opskrifter vælges den, der bruger flest af dem.",
      "“Tøm køleskabet” (ved en dag uden opskrift): serveren finder det friske på Inventar ud fra varernes afdeling (frugt og grønt, brød, kød og fisk, mejeri og køl; konserves, pasta og andet holdbart tæller ikke). Afdelingerne er gemt fra sorteringen; kun nye varer spørges Haiku om. Haiku søger så efter aftensretter, der bruger flest af de friske varer, og der vises op til 5 opskrifter med alle deres ingredienser, hvor dem I har på Inventar er markeret (de friske med fed). Den, der bruger flest friske varer, står først. Den valgte lægges på dagen som med “Find opskrift på nettet”.",
      "Serveren henter siden og læser opskriften selv fra sidens strukturerede data (JSON-LD eller microdata): titel, ingredienser, trin og antal personer. Det kræver ingen AI.",
      "Til sidst tilpasser Haiku opskriften: ingredienser knyttes til ugens tilbud, og retten får en kort beskrivelse, hvis den ikke har en.",
      "Globussen på Opskrifter søger på nettet efter det, der står i søgefeltet (eller dagens ret), og beder om op til 10 sider fra forskellige steder. Serveren læser dem på én gang, og de første 5 med en læsbar opskrift vises, den bedste først, med side, antal personer og ingredienser. Intet gemmes, før du vælger en; først da tilpasser Haiku den, og dagen får opskriftens navn og beskrivelse.",
      "Åbner du Opskrifter fra menuen (ikke til en bestemt dag), søger globussen på samme måde efter det, der står i feltet, uden en tidsgrænse. Den valgte gemmes som en ny opskrift og åbnes: Haiku skriver ingredienser, trin og en almindelig beskrivelse af retten (uden tilbud), og tiden sættes ud fra sidens egen tid (op til 30 min. er Hurtig, op til en time Normal, ellers God tid).",
      "Står der et link i søgefeltet, bliver globussen til et link-ikon: et tryk eller Enter gemmer sidens opskrift på samme måde, uden websøgning (kun Haikus tilpasning, under en halv cent). Et link, der allerede er gemt, gemmes ikke igen. Har siden ingen læsbar opskrift, står der det.",
    ],
    saved: "Opskriften (link, trin, ingredienser) gemmes altid under Opskrifter, og dagen linker til den. Haiku skriver to beskrivelser: dagens, som gerne nævner ugens tilbud, og opskriftens egen uden tilbud. En opskrift, madplanen selv har fundet, og som ingen har rettet eller givet stjerner, erstattes, når der findes en ny til samme ret, medmindre en anden kommende dag bruger den.",
  },
  {
    feature: "recipe-drawing",
    title: "Tegning af retten",
    where: "Opskrifter: den lille tegning i cirklen på hvert opskriftskort",
    trigger: "Opskrifter vises, og der er opskrifter, som ikke er tegnet endnu (nye, eller en opskrift, der har fået et nyt navn).",
    model: "Haiku 5.5",
    steps: [
      "Haiku får rettens navn og beskrivelse og tegner den som et par streger på et 24 × 24-gitter, i samme stil som appens andre ikoner. Svaret er kun SVG-stier; serveren tjekker, at de kun indeholder tegnekommandoer og tal, før de gemmes.",
      "Der tegnes højst 4 ad gangen; resten tegnes, når siden opdateres. Tegningen gemmes på opskriften, så den kun laves én gang. Lykkes den ikke, vises en pande i stedet, og den prøves ikke igen.",
      "Det koster omkring 0,04 cent pr. opskrift.",
    ],
    saved: "Tegningen (stierne) på opskriften.",
  },
  {
    feature: "voice-recipe",
    uses: ["talegenkendelse"],
    title: "Ret opskrift med tale",
    where: "Opskrifter og Lav mad: mikrofonen ved rettens navn, og “Ret med tale”, når du opretter eller redigerer",
    trigger: "du trykker “Ret med tale” og siger, hvad der skal ændres (eller skriver det).",
    model: "Haiku 5.5",
    steps: [
      "Telefonens browser laver talen om til tekst (Chromes talegenkendelse på dansk). Det sker ikke hos Claude.",
      "Haiku får opskriften, som den står i formularen, og beskeden, fx “brug 500 g oksekød og drop baconen”. Den ændrer kun det, der bedes om, og svarer med hele opskriften og én sætning om, hvad den har ændret.",
      "En tom opskrift kan dikteres helt: ret, antal personer, ingredienser og trin.",
      "I Lav mad ændres kun ingredienser, trin og antal personer: på madplanens dag (tilbud og “på listen” bliver ved ingredienserne) eller i den gemte opskrift.",
      "Beskeden om, hvad der er rettet, har “Gem opskrift” og “Annuller”. Intet gemmes før “Gem opskrift”; så vises rettelsen med det samme, og fejler serveren, rulles den tilbage. Det koster ca. 0,01 cent pr. rettelse.",
      "Nye eller omdøbte ingredienser får en emoji, når opskriften gemmes, på samme måde som varer på indkøbslisten (kendte navne fra databasen, nye fra “Sortér efter butik og emojis”).",
    ],
    saved: "Intet, før du gemmer. Derefter opskriften under Opskrifter.",
  },
  {
    feature: "voice-list",
    uses: ["talegenkendelse"],
    title: "Ret liste med tale",
    where: "Lister: mikrofonen i rækken af knapper under feltet, hvor man tilføjer",
    trigger: "du trykker på mikrofonen og siger, hvad der skal ændres, fx “tilføj mælk og to pakker smør, og fjern bananerne”.",
    model: "Haiku 5.5",
    steps: [
      "Telefonens browser laver talen om til tekst (Chromes talegenkendelse på dansk). Det sker ikke hos Claude.",
      "Haiku får listens punkter med numre og beskeden, og svarer med, hvad der skal tilføjes, fjernes, hakkes af, sættes tilbage eller omdøbes, og én sætning om det.",
      "Beskeden har “Gem” og “Annuller”. Intet ændres før “Gem”. Så vises ændringen på listen med det samme, mens serveren gemmer; fejler det, hentes listen igen, som den var. Det koster ca. 0,01 cent pr. besked.",
      "Nye punkter får emoji, som når man skriver dem (kendte navne fra databasen).",
    ],
    saved: "Intet, før du trykker “Gem”. Derefter punkterne på listen.",
  },
  {
    feature: "dinner-offers",
    uses: ["tjek"],
    title: "Tilbud til aftensmad (sortering)",
    where: "bag Foreslå retter og Find opskrift",
    trigger: "nye tilbud skal bruges til madplanen første gang.",
    model: "Haiku 5.5",
    steps: [
      "Hvert nyt tilbud sorteres én gang: kan det bruges til aftensmad eller ej? Ca. 1.000 tilbud bliver til ca. 430.",
      "Svaret gemmes på tilbuddet, så det aldrig spørges om igen. Fejler det, bruges alle tilbud.",
      "Det gør promptene til madplanen meget kortere og derfor billigere.",
    ],
    saved: "Et ja/nej på hvert tilbud.",
  },
  {
    feature: "find-shop",
    uses: ["pricerunner", "emaerket", "trustpilot", "websider"],
    title: "Find side",
    where: "Ønskeseddel, knappen til venstre for ønsket",
    trigger: "du trykker på knappen.",
    model: "Haiku 5.5",
    tools: "websøgning og hentning af sider (højst 6 af hver) og opslag hos e-mærket",
    steps: [
      "Haiku søger ønsket på PriceRunner og læser produktsiden.",
      "Er der ét tydeligt produkt, slår serveren de fem billigste butikker op hos e-mærket for Haiku, og den billigste e-mærkede vælges. Er ingen af dem det, vælges den billigste. Butikker, som PriceRunners kunder giver under 3,5 stjerner, springes over.",
      "Serveren tjekker svaret i stedet for at stole på det: produktsiden er faktisk hentet, butikkens adresse kom fra søgningen, siden findes stadig (ingen 404 eller omstilling til forsiden), og prisen står på siden.",
      "Holder det ikke, linkes til produktets side på PriceRunner. Er ønsket for uklart til ét produkt, linkes til PriceRunners søgning, og du får besked om at skrive ønsket mere præcist.",
      "Systemteksten genbruges fra cache (prompt caching), så den kun betales fuldt én gang ad gangen.",
    ],
    saved: "Link, pris og om butikken er e-mærket, på ønsket. Links, du selv sætter ind, slås også op hos e-mærket, uden AI, når linket gemmes, og når listen åbnes. Hver butik huskes i 30 dage.",
  },
  {
    feature: "link-price",
    uses: ["websider"],
    title: "Pris på link",
    where: "Ønskeseddel",
    trigger: "du selv indtaster eller retter et link, eller skriver et ønske med link (“Lego https://…”).",
    model: "Haiku 5.5",
    tools: "hentning af siden, kun når serveren ikke selv kan",
    steps: [
      "Serveren henter siden og læser prisen fra sidens strukturerede data. Det er gratis og virker hos mange butikker.",
      "Ellers læser Haiku prisen i sidens tekst. Kan serveren slet ikke hente siden, henter Haiku den selv.",
      "En pris fra Claude bruges kun, hvis den faktisk står på siden.",
    ],
    saved: "Prisen på ønsket.",
  },
  {
    feature: "scan-wishes",
    title: "Scan",
    where: "Ønskeseddel",
    trigger: "du tager eller vælger et billede af en ønskeseddel.",
    model: "Opus 5.5",
    steps: [
      "Billedet sendes til Claude, som først vurderer, om det overhovedet viser en ønskeseddel.",
      "Ønskerne læses af med rettet stavning, og en webadresse skrevet ved et ønske bliver dets link. Højst 50 ønsker.",
      "Ønskerne tilføjes listen.",
    ],
    saved: "Ønskerne. Billedet gemmes ikke.",
  },
  {
    feature: "scan-inventory",
    title: "Scan (inventar)",
    where: "Inventar",
    trigger: "du tager eller vælger et billede af køleskabet, et skab, fryseren eller indkøbsposerne.",
    model: "Opus 5.5",
    steps: [
      "Billedet sendes til Claude, som først vurderer, om det viser madvarer.",
      "Varerne skrives som almindelige danske varenavne uden mærke og mængde (“Mælk”, “Hakkede tomater”), én pr. slags. Sodavand skrives med mærke, når det kan læses (“Pepsi Max”), ellers “Sodavand”. Kun varer, Claude tydeligt kan genkende. Højst 60.",
      "Varerne tilføjes listen; dem, der allerede står der, springes over.",
      "Hver ny vare får sin emoji med det samme: kendte varer fra databasen, nye fra samme opslag som “Efter butik”.",
      "Madplanen bruger listen: ingredienser, I har (samme navn, ental/flertal, eller fx “Hvidløg” ved “2 fed hvidløg”), er mærket “Har vi” og ikke valgt til indkøbslisten.",
    ],
    saved: "Varerne. Billedet gemmes ikke.",
  },
  {
    feature: "scan-plan",
    title: "Scan (plan)",
    where: "Plan",
    trigger: "du tager eller vælger et billede af en plan på papir.",
    model: "Opus 5.5",
    steps: [
      "Billedet sendes til Claude, som først vurderer, om det viser en plan, et program eller en liste over opgaver.",
      "Punkterne læses af med rettet stavning. Et punkt med et tidspunkt kommer i programmet, resten er opgaver. Det, der står under en overskrift som “Indkøb”, bliver til “Køb …”. En forklaring ved et punkt, fx i parentes, bliver dets beskrivelse. Højst 60 punkter.",
      "Navne ved et punkt bliver dets ansvarlige. Claude kender familiens navne og dem, der allerede står i planen, så “Em.” kan blive til Emilie. Andre navne skrives, som de står.",
      "Opgaver, der er krydset af eller streget over på papiret, er også krydset af i planen.",
      "Punkter, der allerede står i planen med samme tekst og tidspunkt, springes over, så det samme papir kan scannes igen.",
      "Står datoen på papiret, bliver den planens dato, hvis planen ikke har en.",
    ],
    saved: "Punkterne og datoen. Billedet gemmes ikke.",
  },
  {
    feature: "sort-items",
    title: "Sortér efter butik og emojis",
    where: "Indkøbslister og Inventar",
    trigger: "du trykker “Sortér | Efter butik”.",
    model: "Haiku 5.5",
    steps: [
      "Hver vare får en afdeling i butikken og en emoji. Afdelingerne er små nok til, at ting fra samme hylde står samlet, fx mayonnaise og remoulade, mens æg har deres egen.",
      "Kun varer, appen ikke har set før, sendes til Claude. Resten kendes fra databasen.",
      `Rækkefølgen er: ${GROCERY_SECTIONS.map((section) => GROCERY_SECTION_LABELS[section].replace(/ \(.*/, "")).join(" → ")}. Inden for en afdeling beholder varerne den rækkefølge, de havde.`,
      "Varerne sorteres i butikkens rækkefølge, og nye varer med samme navn får emojien med det samme.",
    ],
    saved: "Afdeling og emoji pr. varenavn, til alle lister.",
  },
  {
    feature: "offer-matching",
    uses: ["tjek"],
    title: "Tilbud til listen",
    where: "Indkøbslister",
    trigger: "du trykker “Vis tilbud”.",
    model: "Haiku 5.5",
    steps: [
      "Hver vare på listen sammenlignes med tilbud, der gælder i dag.",
      "Kun nye varenavne sendes til Claude. Svarene gemmes pr. varenavn.",
      "Appen foreslår butikken med den største anslåede besparelse (på en lang liste evt. to butikker), og du kan vælge en anden i menuen.",
    ],
    saved: "Hvilke tilbud der passer til hvert varenavn.",
  },
  {
    feature: "offer-prices",
    uses: ["tjek"],
    title: "Normalpriser på tilbud",
    where: "Tilbud",
    trigger: "du åbner Tilbud, og der er tilbud uden normalpris.",
    model: "Haiku 5.5",
    steps: [
      "Tilbud, hvor butikken selv oplyser normalprisen, bruger den. Det kræver ingen AI.",
      "Resten får en anslået normalpris fra Claude, 100 tilbud ad gangen. Kun én kørsel ad gangen.",
      "Et skøn over 4 gange tilbudsprisen kasseres, fordi det oftest skyldes en forkert pakningsstørrelse.",
      "Anslåede besparelser står med regnbuetekst: “spar ca. x kr.”.",
    ],
    saved: "Den anslåede normalpris på tilbuddet.",
  },
  {
    feature: "find-ingredients",
    uses: ["tjek"],
    title: "Find ingredienser",
    where: "Madplan (tidligere)",
    trigger: "bruges ikke længere. Find opskrift henter ingredienserne fra opskriften i stedet.",
    model: "Sonnet 5.5",
    steps: ["Fandt ingredienser til en ret, I selv havde skrevet, knyttet til ugens tilbud."],
    notInUse: true,
  },
];

export const OTHER_FLOWS: FlowDoc[] = [
  {
    id: "login",
    uses: ["google-login", "next-auth"],
    title: "Login og adgang",
    text: [
      "Alle logger ind med Google. Appen slår e-mailen op i sin egen liste over, hvem der har adgang, og alle andre bliver afvist.",
      "Admins giver og fjerner adgang under Indstillinger, Adgang. Kun delte lister kan ses uden login.",
    ],
  },
  {
    id: "drift",
    uses: ["vercel", "neon", "github", "google-fonts", "drizzle-kit"],
    title: "Drift og udgivelse",
    text: [
      "Koden ligger på GitHub. Hver ændring får Vercel til at bygge en ny udgave: først opdateres databasen hos Neon, så bygges siderne, og efter et par minutter er den nye udgave i luften.",
      "Under udvikling kører appen på egen computer med en lokal database i stedet for Neon.",
    ],
  },
  {
    id: "tilbud",
    uses: ["tjek"],
    title: "Tilbud",
    text: [
      "Ugens tilbud hentes fra Tjek, som står bag eTilbudsavis. Det er et uofficielt API, så fejler det, bruges de sidste tilbud, vi har.",
      "Tilbuddene hentes igen, når de er over 12 timer gamle. Efter en fejl ventes en halv time.",
    ],
  },
  {
    id: "lister",
    uses: ["dnd-kit"],
    title: "Lister og deling",
    text: [
      "Indkøbslister, huskelister og ønskesedler. En vare, der skrives igen, genbruges i stedet for at blive lagt ind to gange.",
      "På indkøb og inventar bliver mængden læst ud af teksten, både “Mælk 3l” og “3 l mælk”, og vist for sig selv. Det samme gælder “evt” først eller sidst i teksten (“evt mælk”, “Mælk 3l evt.”). Bliver varen tilføjet igen uden “evt”, forsvinder mærket, for så skal den købes. Varen huskes uden mængden og “evt”, så forslag, stjerner, afdelinger og tilbud er de samme, uanset hvor meget der skal købes.",
      "“Mangler vi?” foreslår varer ud fra, hvor ofte og hvornår I plejer at købe dem.",
      "En liste kan deles med et link, som andre kan se uden at logge ind. På en delt ønskeseddel kan de reservere ønsker, og i en delt plan kan de skrive sig på opgaver.",
      "En plan er til en begivenhed, fx nytår. Punkter med et tidspunkt er programmet, resten er opgaver, der kan krydses af. Tider før kl. 5 hører til natten efter og står sidst i programmet. Hvert punkt kan have en eller flere ansvarlige, både familiemedlemmer og andre navne, som ikke behøver adgang til appen, og en lille beskrivelse, som også vises i den delte plan. Alt rettes direkte i rækken med et tryk og gemmes med det samme. Ikonet til venstre skifter mellem program og opgave. En opgave kan ligge under et punkt i programmet og står så der med lille skrift, også når den er udført. Et tryk på dens ikon markerer den som udført, og holdes ikonet nede, åbner menuen, så den kan flyttes. Slettes punktet, bliver dets opgaver stående for sig selv.",
      "Planer med en dato vises på Overblik de sidste 14 dage før.",
    ],
  },
  {
    id: "kalender",
    uses: ["google-kalender", "google-auth"],
    title: "Kalender",
    text: ["Familiens fælles Google-kalender vises i appen, og dagens aftaler står også på madplanen."],
  },
  {
    id: "timer",
    uses: ["minutkald", "push", "web-push"],
    title: "Timere i Lav mad",
    text: [
      "En tid i et trin får en timer. Når den startes, gemmes sluttidspunktet på serveren, og telefonen bliver bedt om lov til notifikationer.",
      "En ekstern tjeneste kalder appen hvert minut. Den sender en push-besked præcis, når en timer er gået, så telefonen ringer, selvom skærmen er slukket. Pause og nulstil fjerner beskeden igen.",
    ],
  },
  {
    id: "skema",
    title: "Skema og figurerne i græsset",
    text: [
      "Hvert medlem har et ugeskema under Medlemmer: arbejde, børnehave, SFO, frikvarter og skoletimer med fag, fra et klokkeslæt til et andet.",
      "Figuren i græsset laver det, skemaet siger lige nu, efter telefonens ur: arbejde er computer og telefon, matematik er computer, idræt er fodbold, frikvarter er leg og så videre. Uden for skemaet laver de deres egne aktiviteter.",
      "Søvn, bil og bus står også på skemaet: mens de sover eller kører, holder de ingen pauser. En blok kan ikke gå over midnat, så søvn fra 20 til 7 er 20:00–23:59 og 00:00–07:00.",
      "Over hovedet stiger små tegn op efter, hvor skemaet har dem: $ på arbejde, bogstaver i skolen og hjerter i børnehaven.",
      "Skabelonerne (arbejde med bil eller bus, børnehave, 0. og 5. klasse) er et sted at starte, med søvn i. Ret tider og fag til det rigtige skema.",
    ],
  },
  {
    id: "himmel",
    uses: ["open-meteo"],
    title: "Himmel og vejr",
    text: [
      "Himlen følger tiden på dagen og vejret i Aabybro fra Open-Meteo, med en svag farve efter temperaturen. Vinden kan ses på himlen: jo mere det blæser, jo flere og hurtigere hvide vindstød, jo hurtigere skyer, og jo mere skrå regn og sne. Vindens navn ved temperaturen følger Beaufort-skalaen fra 0 (stille) til 12 (orkan); alle trin står herunder. Bladene i græsset ligger stille i svag vind og hvirvler afsted fra 4 m/s.",
      "Tryk på vejret på Overblik for at folde vejrudsigten ud. Den viser resten af i dag som en temperaturkurve, farvet efter vejret (gul er sol, grå er skyer, blå er regn, hvid er sne), med vinden som en stiplet linje nederst (højere og fra grøn over gul og orange til rød fra 14 m/s, jo mere det blæser), og de næste 6 dage som en kurve af samme slags, hvor hver dag har sin højeste og laveste temperatur, vejr og nedbør, også med vinden som stiplet linje. Hold fingeren på en kurve for at læse et bestemt tidspunkt. Den hentes sammen med vejret, højst hver halve time, og viser altid det rigtige vejr, også når noget andet simuleres.",
      "Nederst i vejrudsigten kan Simulér vejr og tid foldes ud for at prøve et andet klokkeslæt og en anden ugedag, andet vejr, en anden temperatur og en anden vind. Klokkeslættet og dagen styrer også, hvad familien laver efter deres skema.",
    ],
  },
  {
    id: "forbrug",
    uses: ["claude"],
    title: "Forbrug",
    text: [
      "Hvert kald til Claude logges med funktion, model og tokens, og prisen regnes ud fra listepriserne. Fejlede kald er ikke med.",
      "Anthropic giver ikke saldoen til appen, så den indtastes fra Anthropic Console. Derefter regnes det brugte fra.",
    ],
  },
];

/** One page of the app, for the sitemap. A path with [brackets] has a part that varies. */
export type SitemapPage = { path: string; title: string; text: string; children?: SitemapPage[] };

/** Every page, as the menu and links lead to them. Keep it in step with src/app. */
export const SITEMAP: SitemapPage[] = [
  {
    path: "/",
    title: "Oversigt",
    text: "Dagens aftaler, aftensmaden og listerne, med familien på græsset i bunden.",
    children: [
      {
        path: "/lists",
        title: "Lister",
        text: "Alle lister: indkøb, huskelister, ønskesedler og hvad I har på lager.",
        children: [
          { path: "/lists/[id]", title: "En liste", text: "Varerne på listen, sorteret efter afdeling, med “Mangler vi?” og deling." },
          { path: "/shopping", title: "Indkøb", text: "Fast adresse til standardlisten (appens genvej). Sender videre til den." },
        ],
      },
      { path: "/calendar", title: "Kalender", text: "Familiens Google-kalender." },
      {
        path: "/meals",
        title: "Madplan",
        text: "Ugens aftensmad: forslag, ingredienser, hvem der er hjemme, og tilbud.",
        children: [
          { path: "/meals/[dato]/cook", title: "Lav mad", text: "Dagens ret trin for trin, med timere, antal personer og zoom (stor skrift) til og fra." },
          {
            path: "/recipes",
            title: "Opskrifter",
            text: "Gemte opskrifter med tegning og tid. Søg på nettet eller indsæt et link.",
            children: [
              { path: "/recipes/new", title: "Ny opskrift", text: "Skriv en opskrift selv." },
              { path: "/recipes/[id]", title: "En opskrift", text: "Ingredienser, trin, stjerner og antal personer." },
              { path: "/recipes/[id]/edit", title: "Ret opskrift", text: "Ret navn, ingredienser og trin." },
              { path: "/recipes/[id]/cook", title: "Lav mad", text: "Opskriften trin for trin, som i madplanen." },
            ],
          },
          { path: "/family", title: "Medlemmer", text: "Familien: hvad de kan lide og ikke lide, højde og udseende." },
        ],
      },
      { path: "/stores", title: "Tilbud", text: "Ugens tilbud fra butikkerne. Læg dem på indkøbslisten." },
      {
        path: "/settings",
        title: "Indstillinger",
        text: "Kun for admins (tandhjulet vises ikke for andre). Links til resten herunder.",
        children: [
          { path: "/settings/access", title: "Adgang", text: "Hvem der kan logge ind. Admins giver og fjerner adgang, omdøber og gør andre til admin (men kan ikke fjerne deres egen admin-adgang)." },
          { path: "/usage", title: "Forbrug", text: "Hvad kaldene til Claude har kostet, og hvad der er tilbage." },
          { path: "/settings/releases", title: "Nyheder", text: "Hvad der er lavet om, dag for dag." },
          { path: "/settings/docs", title: "Dokumentation", text: "Denne side." },
        ],
      },
    ],
  },
  { path: "/login", title: "Log ind", text: "Med Google. Kun e-mails i allowed_users kommer ind." },
  { path: "/del/[token]", title: "Delt liste", text: "En liste delt med et link. Kan ses uden at logge ind; ønsker kan reserveres, og opgaver i en plan kan tages." },
  { path: "/api/…", title: "API", text: "Login (Auth.js), listernes varer, annullering af AI-arbejde, og timerne, som en ekstern tjeneste kalder hvert minut." },
];
