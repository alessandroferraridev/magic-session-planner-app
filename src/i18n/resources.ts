export const SUPPORTED_LANGUAGES = ['en', 'it'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'en';

const en = {
  app: { title: 'Magic Session Planner' },
  status: {
    title: 'Server connection',
    description: 'Checks that the app can reach the API and that the API can reach its database.',
    loading: 'Checking connection…',
    apiLabel: 'API',
    apiReachable: 'Reachable',
    databaseLabel: 'Database',
    databaseUp: 'Connected',
    databaseDown: 'Not available',
    schemaPending: 'Database update pending',
    ready: 'Everything is working',
    notReady: 'The API is running but the database is not ready',
    lastChecked: 'Last checked at {{time}}',
    server: 'Server: {{host}}',
    signInLabel: 'Sign-in methods',
    signInNone: 'Not available',
    errorTitle: 'Cannot reach the API',
    errors: {
      configuration: 'The API address is not configured for this build.',
      network: 'Check your internet connection and that the server is running.',
      timeout: 'The server took too long to respond.',
      http: 'The server returned an unexpected error.',
      'invalid-response': 'The server sent a response the app does not understand.',
    },
  },
  actions: { retry: 'Try again', checkAgain: 'Check again' },
  settings: { language: 'Language' },
  languages: { en: 'English', it: 'Italiano' },
};

export type Translation = typeof en;

const it: Translation = {
  app: { title: 'Magic Session Planner' },
  status: {
    title: 'Connessione al server',
    description: "Verifica che l'app raggiunga l'API e che l'API raggiunga il proprio database.",
    loading: 'Verifica della connessione…',
    apiLabel: 'API',
    apiReachable: 'Raggiungibile',
    databaseLabel: 'Database',
    databaseUp: 'Connesso',
    databaseDown: 'Non disponibile',
    schemaPending: 'Aggiornamento del database in sospeso',
    ready: 'Tutto funziona',
    notReady: "L'API è attiva ma il database non è pronto",
    lastChecked: 'Ultima verifica alle {{time}}',
    server: 'Server: {{host}}',
    signInLabel: 'Metodi di accesso',
    signInNone: 'Non disponibili',
    errorTitle: "Impossibile raggiungere l'API",
    errors: {
      configuration: "L'indirizzo dell'API non è configurato per questa build.",
      network: 'Controlla la connessione a internet e che il server sia in esecuzione.',
      timeout: 'Il server ha impiegato troppo tempo a rispondere.',
      http: 'Il server ha restituito un errore inatteso.',
      'invalid-response': "Il server ha inviato una risposta che l'app non riconosce.",
    },
  },
  actions: { retry: 'Riprova', checkAgain: 'Verifica di nuovo' },
  settings: { language: 'Lingua' },
  languages: { en: 'English', it: 'Italiano' },
};

export const resources = {
  en: { translation: en },
  it: { translation: it },
} as const;
