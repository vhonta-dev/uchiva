import {
  isSupportedLocale,
  type LocalePreference,
  persistLocalePreference,
  readLocalePreferenceFromDb,
  readLocalePreferenceSync,
  resolveEffectiveLocale,
  type SupportedLocale,
} from "@/shared/i18n";

type StaticCopy = {
  title: string;
  langLabel: string;
  autoLabel: string;
  heading: string;
  intro: string;
  cta: string;
  afterHeading: string;
  after1: string;
  after2: string;
  after3Prefix: string;
  privacyLink: string;
  after3Suffix: string;
  helpHeading: string;
};

const COPY: Record<SupportedLocale, StaticCopy> = {
  en: {
    title: "Delete your account | Uchiva",
    langLabel: "Language",
    autoLabel: "Browser default",
    heading: "Delete your Uchiva account",
    intro:
      "Open the request page and verify ownership with Google or Apple. If you have a player profile, check its display name before you confirm. You can do this in your browser after uninstalling Uchiva.",
    cta: "Request account deletion",
    afterHeading: "What happens after confirmation",
    after1:
      "Uchiva revokes your sessions immediately when you confirm and completes background removal of your account data during the next daily scheduled cleanup. This includes your profile, photos, friendships, invitations, roster entries, browser notification subscriptions and the games you played, created or recorded actions in.",
    after2:
      "You can hand an open competition you organize to another player on its roster. Open competitions without an eligible successor close. Other players’ unrelated results can remain.",
    after3Prefix: "Backups and security logs expire separately. See the ",
    privacyLink: "Uchiva privacy policy",
    after3Suffix: " for retention details.",
    helpHeading: "Help signing in",
  },
  uk: {
    title: "Видалення акаунта | Uchiva",
    langLabel: "Мова",
    autoLabel: "Мова браузера",
    heading: "Видалення акаунта Uchiva",
    intro:
      "Відкрийте сторінку запиту та підтвердьте право власності через Google або Apple. Якщо у вас є профіль гравця, перевірте його ім’я перед підтвердженням. Це можна зробити в браузері навіть після видалення Uchiva.",
    cta: "Запросити видалення акаунта",
    afterHeading: "Що відбувається після підтвердження",
    after1:
      "Uchiva миттєво анулює ваші сесії після підтвердження та завершить фонове видалення даних під час наступного щоденного очищення. Це включає ваш профіль, фото, друзів, запрошення, участь у складах, підписки на сповіщення та ігри, в яких ви грали, створювали або записували дії.",
    after2:
      "Ви можете передати відкрите змагання, яке організовуєте, іншому гравцю з його складу. Відкриті змагання без відповідного наступника закриються. Непов’язані результати інших гравців можуть зберегтися.",
    after3Prefix:
      "Резервні копії та журнали безпеки видаляються окремо. Деталі зберігання дивіться у ",
    privacyLink: "Політиці конфіденційності Uchiva",
    after3Suffix: ".",
    helpHeading: "Допомога зі входом",
  },
  cs: {
    title: "Smazání účtu | Uchiva",
    langLabel: "Jazyk",
    autoLabel: "Výchozí prohlížeč",
    heading: "Smazání účtu Uchiva",
    intro:
      "Otevřete stránku žádosti a ověřte vlastnictví přes Google nebo Apple. Pokud máte hráčský profil, před potvrzením zkontrolujte jeho zobrazované jméno. Můžete to provést v prohlížeči i po odinstalování Uchiva.",
    cta: "Požádat o smazání účtu",
    afterHeading: "Co se stane po potvrzení",
    after1:
      "Uchiva ihned po potvrzení zruší vaše relace a dokončí odstranění dat účtu na pozadí během příštího denního úklidu. Zahrnuje to váš profil, fotky, přátelství, pozvánky, záznamy na soupiskách, odběry oznámení a hry, které jste hráli, vytvořili nebo v nich zapisovali akce.",
    after2:
      "Otevřenou soutěž, kterou organizujete, můžete předat jinému hráči na její soupisce. Otevřené soutěže bez vhodného nástupce se uzavřou. Nesouvisející výsledky ostatních hráčů mohou zůstat.",
    after3Prefix:
      "Zálohy a bezpečnostní protokoly expirují zvlášť. Podrobnosti najdete v ",
    privacyLink: "zásadách ochrany soukromí Uchiva",
    after3Suffix: ".",
    helpHeading: "Pomoc s přihlášením",
  },
  sk: {
    title: "Vymazanie účtu | Uchiva",
    langLabel: "Jazyk",
    autoLabel: "Predvolený prehliadač",
    heading: "Vymazanie účtu Uchiva",
    intro:
      "Otvorte stránku žiadosti a overte vlastníctvo cez Google alebo Apple. Ak máte hráčsky profil, pred potvrdením skontrolujte jeho zobrazované meno. Môžete to urobiť v prehliadači aj po odinštalovaní Uchiva.",
    cta: "Požiadať o vymazanie účtu",
    afterHeading: "Čo sa stane po potvrdení",
    after1:
      "Uchiva ihneď po potvrdení zruší vaše relácie a dokončí odstránenie dát účtu na pozadí počas nasledujúceho denného čistenia. Zahŕňa to váš profil, fotky, priateľstvá, pozvánky, záznamy na súpiskách, odbery oznámení a hry, ktoré ste hrali, vytvorili alebo v nich zapisovali akcie.",
    after2:
      "Otvorenú súťaž, ktorú organizujete, môžete odovzdať inému hráčovi na jej súpiske. Otvorené súťaže bez vhodného nástupcu sa uzavrú. Nesúvisiace výsledky ostatných hráčov môžu zostať.",
    after3Prefix:
      "Zálohy a bezpečnostné protokoly expirujú osobitne. Podrobnosti nájdete v ",
    privacyLink: "zásadách ochrany súkromia Uchiva",
    after3Suffix: ".",
    helpHeading: "Pomoc s prihlásením",
  },
  pl: {
    title: "Usuń konto | Uchiva",
    langLabel: "Język",
    autoLabel: "Domyślny przeglądarki",
    heading: "Usuń konto Uchiva",
    intro:
      "Otwórz stronę zgłoszenia i zweryfikuj własność przez Google lub Apple. Jeśli masz profil gracza, sprawdź jego wyświetlaną nazwę przed potwierdzeniem. Możesz to zrobić w przeglądarce także po odinstalowaniu Uchiva.",
    cta: "Poproś o usunięcie konta",
    afterHeading: "Co dzieje się po potwierdzeniu",
    after1:
      "Uchiva natychmiast unieważnia Twoje sesje po potwierdzeniu i kończy usuwanie danych konta w tle podczas następnego codziennego czyszczenia. Obejmuje to profil, zdjęcia, znajomości, zaproszenia, wpisy w składach, subskrypcje powiadomień oraz mecze, w których grałeś, które tworzyłeś lub w których zapisywałeś akcje.",
    after2:
      "Możesz przekazać otwarty turniej, który organizujesz, innemu graczowi ze składu. Otwarte turnieje bez uprawnionego następcy zostaną zamknięte. Niepowiązane wyniki innych graczy mogą pozostać.",
    after3Prefix:
      "Kopie zapasowe i dzienniki bezpieczeństwa wygasają osobno. Szczegóły znajdziesz w ",
    privacyLink: "polityce prywatności Uchiva",
    after3Suffix: ".",
    helpHeading: "Pomoc z logowaniem",
  },
  de: {
    title: "Konto löschen | Uchiva",
    langLabel: "Sprache",
    autoLabel: "Browser-Standard",
    heading: "Uchiva-Konto löschen",
    intro:
      "Öffnen Sie die Antragsseite und bestätigen Sie die Inhaberschaft mit Google oder Apple. Falls Sie ein Spielerprofil haben, prüfen Sie vor der Bestätigung dessen Anzeigenamen. Dies ist auch nach der Deinstallation von Uchiva im Browser möglich.",
    cta: "Kontolöschung anfordern",
    afterHeading: "Was nach der Bestätigung passiert",
    after1:
      "Uchiva widerruft Ihre Sitzungen sofort nach der Bestätigung und entfernt Ihre Kontodaten bei der nächsten täglichen Bereinigung im Hintergrund. Dazu gehören Profil, Fotos, Freundschaften, Einladungen, Teilnahmelisten, Benachrichtigungsabos sowie Spiele, die Sie gespielt, erstellt oder gezählt haben.",
    after2:
      "Sie können einen offenen Wettbewerb, den Sie organisieren, an einen anderen Spieler der Liste übergeben. Offene Wettbewerbe ohne geeigneten Nachfolger werden geschlossen. Unabhängige Ergebnisse anderer Spieler können erhalten bleiben.",
    after3Prefix:
      "Backups und Sicherheitsprotokolle laufen gesondert ab. Details finden Sie in der ",
    privacyLink: "Uchiva-Datenschutzerklärung",
    after3Suffix: ".",
    helpHeading: "Hilfe bei der Anmeldung",
  },
  fr: {
    title: "Supprimer votre compte | Uchiva",
    langLabel: "Langue",
    autoLabel: "Navigateur par défaut",
    heading: "Supprimer votre compte Uchiva",
    intro:
      "Ouvrez la page de demande et vérifiez la propriété avec Google ou Apple. Si vous avez un profil de joueur, vérifiez son nom affiché avant de confirmer. Vous pouvez le faire dans votre navigateur même après avoir désinstallé Uchiva.",
    cta: "Demander la suppression du compte",
    afterHeading: "Ce qui se passe après confirmation",
    after1:
      "Uchiva révoque immédiatement vos sessions dès confirmation et termine la suppression en arrière-plan lors du prochain nettoyage quotidien. Cela inclut votre profil, vos photos, vos amis, vos invitations, vos inscriptions, vos abonnements aux notifications et les parties jouées, créées ou enregistrées.",
    after2:
      "Vous pouvez transférer une compétition ouverte que vous organisez à un autre joueur de la liste. Les compétitions ouvertes sans successeur éligible ferment. Les résultats indépendants d’autres joueurs peuvent rester.",
    after3Prefix:
      "Les sauvegardes et journaux de sécurité expirent séparément. Consultez la ",
    privacyLink: "politique de confidentialité Uchiva",
    after3Suffix: " pour plus de détails.",
    helpHeading: "Aide à la connexion",
  },
  es: {
    title: "Eliminar cuenta | Uchiva",
    langLabel: "Idioma",
    autoLabel: "Predeterminado del navegador",
    heading: "Eliminar tu cuenta de Uchiva",
    intro:
      "Abre la página de solicitud y verifica la titularidad con Google o Apple. Si tienes un perfil de jugador, comprueba tu nombre visible antes de confirmar. Puedes hacerlo en el navegador incluso después de desinstalar Uchiva.",
    cta: "Solicitar eliminación de cuenta",
    afterHeading: "Qué ocurre tras la confirmación",
    after1:
      "Uchiva revoca tus sesiones de inmediato al confirmar y completa la eliminación en segundo plano durante la siguiente limpieza diaria programada. Esto incluye tu perfil, fotos, amistades, invitaciones, plantillas, suscripciones de notificaciones y las partidas que jugaste, creaste o anotaste.",
    after2:
      "Puedes ceder una competición abierta que organices a otro jugador de su plantilla. Las competiciones abiertas sin sucesor válido se cerrarán. Los resultados no relacionados de otros jugadores pueden conservarse.",
    after3Prefix:
      "Las copias de seguridad y los registros de seguridad caducan por separado. Consulta la ",
    privacyLink: "política de privacidad de Uchiva",
    after3Suffix: " para ver los detalles de retención.",
    helpHeading: "Ayuda para iniciar sesión",
  },
};

function applyLocale(preference: LocalePreference) {
  const locale = resolveEffectiveLocale(preference);
  const copy = COPY[locale] ?? COPY.en;
  document.documentElement.lang = locale;
  document.title = copy.title;
  const select = document.getElementById(
    "uchiva-delete-lang",
  ) as HTMLSelectElement | null;
  if (select) {
    select.value = preference ?? "auto";
    select.setAttribute("aria-label", copy.langLabel);
    const autoOpt = select.querySelector('option[value="auto"]');
    if (autoOpt) autoOpt.textContent = `🌐 ${copy.autoLabel}`;
  }
  for (const key of [
    "langLabel",
    "heading",
    "intro",
    "cta",
    "afterHeading",
    "after1",
    "after2",
    "helpHeading",
  ] as const) {
    const el = document.querySelector(`[data-i18n="${key}"]`);
    if (el) el.textContent = copy[key];
  }
  const after3 = document.querySelector('[data-i18n="after3"]');
  if (after3) {
    after3.textContent = "";
    after3.append(copy.after3Prefix);
    const link = document.createElement("a");
    link.href = "/privacy";
    link.textContent = copy.privacyLink;
    after3.append(link, copy.after3Suffix);
  }
}

const initial = readLocalePreferenceSync();
applyLocale(initial);
void readLocalePreferenceFromDb().then((stored) => {
  if (stored !== undefined) applyLocale(stored);
});

const select = document.getElementById(
  "uchiva-delete-lang",
) as HTMLSelectElement | null;
select?.addEventListener("change", () => {
  const value = select.value;
  const next: LocalePreference = isSupportedLocale(value) ? value : null;
  void persistLocalePreference(next);
  applyLocale(next);
});
