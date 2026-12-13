/** All user-facing text. The UI is Danish; code stays English. */
export const strings = {
  appName: "Familien",
  appDescription: "Familiens kalender og lister",

  nav: {
    overview: "Oversigt",
    calendar: "Kalender",
    lists: "Lister",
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
    noItems: "Listen er tom.",
    editingComingSoon: "Snart kan du tilføje og afkrydse ting her.",
    back: "Alle lister",
  },

  roles: { adult: "Voksen", child: "Barn" },

  notFound: {
    title: "Siden findes ikke",
    backHome: "Gå til oversigten",
  },
} as const;
