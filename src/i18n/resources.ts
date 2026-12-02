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
  auth: {
    signInTitle: 'Organize Magic games near you',
    signInSubtitle: 'Sign in to host or join in-person sessions.',
    continueWithGoogle: 'Continue with Google',
    continueWithApple: 'Continue with Apple',
    signingIn: 'Signing in…',
    recovery:
      'You sign in with your Google account; there is no separate password. If you lose access to it, recover it through Google.',
    serverStatus: 'Server status',
    errors: {
      noAccount:
        'No Google account is available on this device. Add one in Android settings and try again.',
      unsupported: 'Sign-in with Google is not available on this device yet.',
      appleUnavailable: 'Sign in with Apple is not available on this device.',
      failed: 'Sign-in did not complete. Try again.',
      rejected: 'Google sign-in could not be verified. Try again.',
      expired: 'The sign-in attempt expired. Try again.',
      unavailable: 'This account is not available.',
      rateLimited: 'Too many attempts. Try again in {{seconds}} seconds.',
      network: 'Check your internet connection and try again.',
    },
  },
  onboarding: {
    title: 'Complete your profile',
    intro: 'This is how other players will see you.',
    nameLabel: 'Public display name',
    nameHint: '2 to 40 characters. It is shown to other players and is not your Google name.',
    adult: 'I confirm I am 18 or older',
    policySummary:
      'Sessions are in-person gatherings. Exact locations are shared only with approved players and the host. Report unsafe behaviour: accounts can be suspended.',
    policy:
      'I accept the terms and community rules (version {{version}}) and have read the privacy information.',
    submit: 'Continue',
    errors: {
      nameLength: 'Use 2 to 40 characters.',
      nameCharacters: 'Remove control or invisible characters.',
      nameBlocked: 'Choose a different name: it cannot suggest staff or the service.',
      policyOutdated: 'The terms were updated. Review them and try again.',
      generic: 'Could not save your profile. Try again.',
    },
  },
  home: {
    title: 'Welcome, {{name}}',
    body: 'Hosting and discovering sessions arrive in the next updates.',
    settings: 'Settings',
  },
  settingsScreen: {
    title: 'Settings',
    devices: 'Signed-in devices',
    thisDevice: 'This device',
    otherDevice: 'Other device',
    lastUsed: 'Last used {{time}}',
    revoke: 'Sign out this device',
    linkedProviders: 'Sign-in methods',
    link: 'Link {{provider}}',
    unlink: 'Remove {{provider}}',
    onlyMethod:
      'This is your only sign-in method. If you lose access to {{provider}}, the app has no other way to recover your account.',
    onlyMethodLink: 'Link a second method to keep access if one of them is lost.',
    unlinkTitle: 'Remove {{provider}}?',
    unlinkBody:
      'You will confirm with {{remaining}}. Every device, including this one, will be signed out; sign in again with {{remaining}}.',
    cancel: 'Cancel',
    confirmUnlink: 'Remove and sign out',
    identityErrors: {
      alreadyLinked:
        'This {{provider}} account already belongs to another profile. Profiles are never merged.',
      providerLinked: '{{provider}} is already linked.',
      lastIdentity: 'You cannot remove your only sign-in method.',
      notLinked: '{{provider}} is not linked.',
      rejected: 'Verification failed or took longer than five minutes. Try again.',
      failed: 'The change did not complete. Try again.',
    },
    logout: 'Sign out',
    logoutAll: 'Sign out everywhere',
    loadError: 'Could not load this information.',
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
  auth: {
    signInTitle: 'Organizza partite di Magic vicino a te',
    signInSubtitle: 'Accedi per organizzare o partecipare a sessioni dal vivo.',
    continueWithGoogle: 'Continua con Google',
    continueWithApple: 'Continua con Apple',
    signingIn: 'Accesso in corso…',
    recovery:
      "Accedi con il tuo account Google: non esiste una password separata. Se perdi l'accesso, recuperalo tramite Google.",
    serverStatus: 'Stato del server',
    errors: {
      noAccount:
        'Nessun account Google disponibile su questo dispositivo. Aggiungine uno nelle impostazioni di Android e riprova.',
      unsupported: "L'accesso con Google non è ancora disponibile su questo dispositivo.",
      appleUnavailable: 'Accedi con Apple non è disponibile su questo dispositivo.',
      failed: "L'accesso non è stato completato. Riprova.",
      rejected: "Non è stato possibile verificare l'accesso con Google. Riprova.",
      expired: 'Il tentativo di accesso è scaduto. Riprova.',
      unavailable: 'Questo account non è disponibile.',
      rateLimited: 'Troppi tentativi. Riprova tra {{seconds}} secondi.',
      network: 'Controlla la connessione a internet e riprova.',
    },
  },
  onboarding: {
    title: 'Completa il tuo profilo',
    intro: 'È così che ti vedranno gli altri giocatori.',
    nameLabel: 'Nome pubblico',
    nameHint: 'Da 2 a 40 caratteri. Lo vedono gli altri giocatori e non è il tuo nome Google.',
    adult: 'Confermo di avere almeno 18 anni',
    policySummary:
      'Le sessioni sono incontri dal vivo. Il luogo esatto è condiviso solo con i giocatori approvati e con chi organizza. Segnala i comportamenti scorretti: gli account possono essere sospesi.',
    policy:
      "Accetto i termini e le regole della community (versione {{version}}) e ho letto l'informativa sulla privacy.",
    submit: 'Continua',
    errors: {
      nameLength: 'Usa da 2 a 40 caratteri.',
      nameCharacters: 'Rimuovi i caratteri di controllo o invisibili.',
      nameBlocked: 'Scegli un altro nome: non può far pensare allo staff o al servizio.',
      policyOutdated: 'I termini sono stati aggiornati. Rileggili e riprova.',
      generic: 'Non è stato possibile salvare il profilo. Riprova.',
    },
  },
  home: {
    title: 'Ciao, {{name}}',
    body: 'Organizzare e cercare sessioni arriverà nei prossimi aggiornamenti.',
    settings: 'Impostazioni',
  },
  settingsScreen: {
    title: 'Impostazioni',
    devices: 'Dispositivi connessi',
    thisDevice: 'Questo dispositivo',
    otherDevice: 'Altro dispositivo',
    lastUsed: 'Ultimo utilizzo {{time}}',
    revoke: 'Disconnetti questo dispositivo',
    linkedProviders: 'Metodi di accesso',
    link: 'Collega {{provider}}',
    unlink: 'Rimuovi {{provider}}',
    onlyMethod:
      "Questo è il tuo unico metodo di accesso. Se perdi l'accesso a {{provider}}, l'app non ha altri modi per recuperare il tuo account.",
    onlyMethodLink:
      "Collega un secondo metodo per non perdere l'accesso se uno dei due viene meno.",
    unlinkTitle: 'Rimuovere {{provider}}?',
    unlinkBody:
      'Confermerai con {{remaining}}. Tutti i dispositivi, compreso questo, verranno disconnessi; accedi di nuovo con {{remaining}}.',
    cancel: 'Annulla',
    confirmUnlink: 'Rimuovi ed esci',
    identityErrors: {
      alreadyLinked:
        'Questo account {{provider}} appartiene già a un altro profilo. I profili non vengono mai uniti.',
      providerLinked: '{{provider}} è già collegato.',
      lastIdentity: 'Non puoi rimuovere il tuo unico metodo di accesso.',
      notLinked: '{{provider}} non è collegato.',
      rejected: 'Verifica non riuscita o durata più di cinque minuti. Riprova.',
      failed: 'La modifica non è stata completata. Riprova.',
    },
    logout: 'Esci',
    logoutAll: 'Esci da tutti i dispositivi',
    loadError: 'Non è stato possibile caricare queste informazioni.',
  },
  actions: { retry: 'Riprova', checkAgain: 'Verifica di nuovo' },
  settings: { language: 'Lingua' },
  languages: { en: 'English', it: 'Italiano' },
};

export const resources = {
  en: { translation: en },
  it: { translation: it },
} as const;
