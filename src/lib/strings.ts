/** All user-facing text. The UI is Danish; code stays English. */
export const strings = {
  appName: "Familien",
  appDescription: "Familiens kalender og lister",

  nav: {
    overview: "Oversigt",
    calendar: "Kalender",
    lists: "Lister",
    meals: "Madplan",
    stores: "Tilbud",
  },

  stores: {
    title: "Tilbud",
    intro: "Ugens tilbud fra butikkerne. Hentes fra eTilbudsavis.",
    all: "Alle",
    search: "Søg i tilbud…",
    refresh: "Hent igen",
    refreshing: "Henter…",
    noOffers: "Ingen tilbud fundet.",
    updated: (when: string) => `Opdateret ${when}`,
    neverFetched: "Ikke hentet endnu",
    fetchFailed: (store: string) => `Kunne ikke hente tilbud fra ${store}. Viser de seneste, vi har.`,
    validUntil: (date: string) => `Til ${date}`,
    validFrom: (date: string) => `Fra ${date}`,
    count: (count: number) => (count === 1 ? "1 tilbud" : `${count} tilbud`),
    showMore: (count: number) => `Vis ${count} mere`,
  },

  auth: {
    title: "Log ind",
    intro: "Log ind for at se familiens kalender og lister.",
    googleButton: "Log ind med Google",
    logout: "Log ud",
    devLoginTitle: "Udviklerlogin",
    devLoginHint: "Kun tilgængeligt lokalt. Brug en e-mail fra listen over brugere.",
    devLoginButton: "Log ind",
    emailLabel: "E-mail",
    errors: {
      AccessDenied: "Din Google-konto har ikke adgang til Familien.",
      CredentialsSignin: "E-mailen er ikke på listen over brugere.",
      default: "Login mislykkedes. Prøv igen.",
    } as Record<string, string>,
  },

  overview: {
    greeting: (name: string) => `Hej, ${name}`,
    upcomingEvents: "Kommende begivenheder",
    calendarComingSoon: "Familiekalenderen bliver forbundet i næste version.",
    shopping: "Indkøb",
    openItems: (count: number) => (count === 1 ? "1 ting mangler" : `${count} ting mangler`),
    noShoppingList: "Der er ingen indkøbsliste endnu.",
    family: "Familien",
    seeAll: "Se alle",
  },

  calendar: {
    title: "Kalender",
    comingSoon: "Her kommer familiens begivenheder fra Google Kalender.",
  },

  lists: {
    title: "Lister",
    empty: "Der er ingen lister endnu.",
    types: { shopping: "Indkøb", todo: "To do" },
    openItems: (count: number) => (count === 1 ? "1 åben" : `${count} åbne`),
    back: "Alle lister",

    addPlaceholder: { shopping: "Tilføj vare…", todo: "Tilføj opgave…" },
    addButton: "Tilføj",
    emptyOpen: { shopping: "Indkøbslisten er tom.", todo: "Ingen opgaver." },
    doneSection: (count: number) => `Afkrydset (${count})`,
    clearDone: "Ryd afkrydsede",
    autoSort: "Sortér efter butik",
    autoSorting: "Sorterer…",
    autoSortError: "Automatisk sortering virker ikke lige nu. Prøv igen senere.",
    suggestions: "Forslag fra tidligere",
    onOffer: (count: number) => (count === 1 ? "På tilbud ét sted" : `På tilbud ${count} steder`),
    offerTag: (store: string, price: string, heading: string) => `${store}: ${heading}, ${price}`,
    addSuggestion: (text: string) => `Tilføj ${text}`,
    suggestionCount: (count: number) =>
      count === 1 ? "1 forslag. Brug pil op og ned for at vælge." : `${count} forslag. Brug pil op og ned for at vælge.`,
    markDone: (text: string) => `Afkryds ${text}`,
    markOpen: (text: string) => `Fortryd afkrydsning af ${text}`,
    editItem: (text: string) => `Ret ${text}`,
    deleteItem: (text: string) => `Slet ${text}`,
    moveItem: (text: string) => `Flyt ${text}`,
    dragInstructions:
      "Tryk mellemrum eller enter for at løfte. Brug piletasterne til at flytte, mellemrum eller enter for at slippe, og escape for at fortryde.",
    dragStart: (text: string) => `${text} er løftet.`,
    dragOver: (text: string, position: number) => `${text} er flyttet til plads ${position}.`,
    dragEnd: (text: string, position: number) => `${text} er sluppet på plads ${position}.`,
    dragCancel: (text: string) => `Flytning af ${text} er fortrudt.`,
    rename: "Omdøb",
    save: "Gem",
    cancel: "Annullér",
    deleteList: "Slet liste",
    confirmDeleteList: (name: string) => `Slet listen "${name}" og alt på den?`,
    syncError: "Noget gik galt. Listen er hentet igen.",
    listGone: "Listen er blevet slettet.",

    newList: "Ny liste",
    newListName: "Navn",
    newListType: "Type",
    create: "Opret",
  },

  roles: { adult: "Voksen", child: "Barn" },

  notFound: {
    title: "Siden findes ikke",
    backHome: "Gå til oversigten",
  },
} as const;
