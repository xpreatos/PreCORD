# PreCORD --- kontekst projektu dla Codex

> Ten plik jest skrótem kontekstu projektu i sposobu współpracy. Przed
> zmianami w kodzie przeczytaj go w całości. Następnie sprawdź
> rzeczywisty stan plików --- ten dokument może nie uwzględniać
> najnowszych zmian.

## 1. Projekt i środowisko

-   Nazwa aplikacji: **PreCORD**.
-   Aplikacja webowa: React + Vite, z backendem/usługami Supabase.
-   Główny plik logiki i interfejsu: `frontend/src/App.jsx` (sprawdź
    rzeczywistą strukturę katalogów).
-   Style: `App.css`, `index.css` (lokalizacja do sprawdzenia).
-   Ikony: `lucide-react`.
-   Hosting: Vercel. Znany adres wdrożenia:
    `https://precord-beryl.vercel.app/`.
-   Środowisko użytkownika: Windows 11, VS Code.
-   Użytkownik pracuje przede wszystkim nad wersją WWW. Aplikacja
    desktopowa (np. Electron) i mobilna są planami na później, po
    dopracowaniu wersji webowej.
-   Nie zakładaj, że wszystkie informacje poniżej nadal są aktualne.
    Zawsze najpierw sprawdź obecny kod i konfigurację.

## 2. Najważniejsze zasady współpracy

Użytkownik woli konkretne, etapowe zmiany, ale nie wymaga ograniczenia do
jednej zmiany naraz. Można wykonać kilka powiązanych usprawnień w ramach
jednego zadania, bez sztucznego zatrzymywania się po każdej zmianie.

1.  Podawaj dokładne instrukcje: jaki plik otworzyć, jaki fragment
    znaleźć i dokładnie co wkleić/zamienić.
2.  Przy wymianie kodu podawaj pełny fragment do zastąpienia oraz jasne
    granice („zamień od... do...").
3.  Nie dawaj ogólnych instrukcji typu „znajdź odpowiedni useEffect" bez
    wskazania konkretnego tekstu do wyszukania.
4.  Pokazuj konkretne zmiany i ich efekt; proś o potwierdzenie lub test
    tylko wtedy, gdy jest potrzebny do dalszej diagnozy.
5.  Nie proponuj ponownie funkcji, które już są zrobione.
6.  Użytkownik zwykle woli instrukcje do edytora VS Code niż polecenia
    terminala.
7.  Przed ryzykownymi zmianami użytkownik robi kopię kodu w pliku
    tekstowym. Przypominaj o kopii, gdy zmiana jest duża lub ryzykowna.
8.  Nie rób dużego
    refaktoru bez uzgodnienia.
9.  Użytkownik chce pracować na działającej wersji WWW/deployu, ale
    zmiany kodu wykonuje w lokalnym projekcie i publikuje przez swój
    dotychczasowy proces.

## 3. Preferencje wyglądu

-   Styl: ciemny, kompaktowy, nowoczesny, „Swiss Modern".
-   Font: Inter.
-   Kolory akcentów: czerwony `#ff4545` i pomarańczowo-złoty `#ffad46`.
-   Cienkie separatory, małe odstępy i zwięzłe komponenty.
-   Unikać dużych, ciężkich, typowo-discordowych elementów i domyślnych
    białych przycisków.
-   Ikony ustawień/zębatki zwykle szare, pomarańczowe po najechaniu, bez
    stałego tła.
-   Menu kanałów ma otwierać się po kliknięciu, nie po samym najechaniu.

## 4. Funkcje, które według dotychczasowych ustaleń już istnieją

To lista orientacyjna --- przed uznaniem czegoś za działające sprawdź
implementację.

### Serwery, kanały i wiadomości

-   Tworzenie/zarządzanie serwerami.
-   Niestandardowa ikona serwera i przesyłanie obrazu.
-   Wyszukiwanie wiadomości przeniesione do ikony wyszukiwania w
    nagłówku aktywnego serwera; zakres wyszukiwania ograniczony do tego
    serwera.
-   Kanały i kategorie: tworzenie, usuwanie, zmiana nazwy, przenoszenie.
-   Niestandardowe emoji serwerowe, składnia `:nazwa:`.
-   Zaproszenia: tworzenie, kopiowanie, unieważnianie i dołączanie przez
    `/invite/...`.
-   Menu kontekstowe wiadomości.
-   Oznaczanie edytowanej wiadomości jako „(edytowano)".
-   Podstawowy system ról i uprawnień, m.in. `sendMessages`,
    `manageMessages`, `manageChannels`, `manageRoles`, `kickMembers`,
    `manageInvites`.
-   Właściciel serwera ma obejście uprawnień.
-   Wyrzucanie członka serwera jest ograniczone uprawnieniem
    `kickMembers`; przycisk jest ukrywany osobom bez uprawnień.
-   Panel zarządzania rolami członka otwiera się dopiero po kliknięciu.

### Profil i konto

-   Edycja nazwy wyświetlanej, unikalnej nazwy użytkownika, opisu,
    avatara i statusu.
-   Unikalna nazwa użytkownika przechowywana w
    `precord_unique_username`, sanitizowana do małych liter, znaków
    `a-z`, cyfr i `_`, maks. 20 znaków.
-   Opis profilu ma limit 100 znaków.
-   Domyślna nazwa wyświetlana historycznie: `Olek`.
-   Domyślny opis historycznie: `Tworzę PreCORD 🚀`.
-   Status i avatar są przechowywane lokalnie i/lub synchronizowane z
    profilem Supabase --- sprawdź aktualny kod.
-   Zmiana tekstu po rejestracji przypomina użytkownikowi o sprawdzeniu
    folderu Spam.

### Znajomi i DM

-   Wiadomości prywatne (DM).
-   Dodawanie/obsługa znajomych i zaproszeń.
-   Blokowanie i odblokowywanie użytkowników zostało częściowo
    zintegrowane z Supabase --- patrz sekcja 6.
-   W DM renderowane są avatary nadawców.
-   Automatyczne przewijanie DM na dół zostało właśnie dodane ---
    szczegóły w sekcji 5.

### Ustawienia i rejestracja

-   Supabase Auth z potwierdzaniem e-mail.
-   Skonfigurowany niestandardowy SMTP Gmail dla PreCORD (hasło
    aplikacji Google, nie zwykłe hasło Gmail).
-   Supabase URL Configuration ustawione dla wdrożenia Vercel;
    pozostawiony adres localhost do testów.
-   Link potwierdzający rejestrację przekierowuje na wdrożoną stronę
    PreCORD.

## 5. Ostatnie zmiany i bieżący punkt pracy (stan na 13.12.2026)

### A. Automatyczne przewijanie DM

Użytkownik dodał w `App.jsx`:

``` jsx
const dmMessagesEndRef = useRef(null);
```

Ten ref został dodany wśród pozostałych refów.

W kontenerze wiadomości DM
(`<div className="messages-area dm-messages-area">`) po renderowaniu
wiadomości i ewentualnego komunikatu o braku wyników wyszukiwania
dodano:

``` jsx
<div ref={dmMessagesEndRef} />
```

Pod deklaracją `filteredDMMessages` dodano:

``` jsx
useEffect(() => {
  dmMessagesEndRef.current?.scrollIntoView({
    behavior: "smooth",
  });
}, [activeDM?.tag, activeDM?.messages]);
```

Użytkownik potwierdził wklejenie tych zmian. Nie wiadomo jeszcze, czy
efekt został przetestowany i czy działa poprawnie. Nie dodawaj ponownie
tych samych elementów bez sprawdzenia plików.

### B. Synchronizacja wiadomości na żywo

W kodzie użytkownika znaleziono już Supabase Realtime dla wiadomości
serwerowych:

``` jsx
const messagesChannel = supabase
  .channel(`messages-${databaseChannel.id}`)
  .on(
    "postgres_changes",
    {
      event: "INSERT",
      schema: "public",
      table: "server_messages",
    },
    (payload) => {
      console.log("NOWA WIADOMOŚĆ REALTIME:", payload.new);

      setDatabaseMessages((previous) => {
        if (previous.some((message) => message.id === payload.new.id)) {
          return previous;
        }

        return [...previous, payload.new];
      });
    }
  )
  .subscribe((status) => {
    console.log("STATUS REALTIME:", status);
  });

return () => {
  supabase.removeChannel(messagesChannel);
};
```

Ten efekt zależy od
`[session, activeServerId, activeChannel, databaseChannels]`.

W kodzie DM znaleziono również istniejący Realtime listener na tabeli
`direct_messages`. Jego logika: - pobiera wiadomości funkcją
`loadMessages()` przez `.select("*")`, filtrując parę nadawca/odbiorca i
sortując po `created_at`; - tworzy kanał
`.channel(\`dm-${userId}-${friendId}\`)`; - nasłuchuje`postgres_changes`z`event:
"INSERT"`na`public.direct_messages`; - sprawdza, czy nowa wiadomość należy do aktualnej rozmowy; - mapuje przez`mapDM`; - dopisuje wiadomość do`dmConversations`, unikając duplikatów po`id`; - czyści kanał w cleanup przez`supabase.removeChannel(channel)`; - zależności efektu ograniczono do ID użytkownika, aktywnej rozmowy oraz danych znajomego i profilu potrzebnych do mapowania wiadomości.

Użytkownik chce poprawić: 1. szybkość pojawiania się nowych wiadomości
na czacie, 2. szybkość ładowania avatarów, 3. aktualizacje bez ręcznego
F5.

**Ważne:** Realtime już istnieje dla `server_messages` i
`direct_messages`. Nie dodawaj kolejnych, duplikujących się listenerów.
Użytkownik nadal zgłasza, że czasem musi odświeżyć stronę. Logi z
wdrożenia pokazały `STATUS DM REALTIME: SUBSCRIBED`, ale nie dowodzą
odbioru zdarzenia INSERT. Lokalnie dodano log zdarzenia DM oraz zawężono
zależności listenera serwerowego, żeby ograniczyć niepotrzebne zamykanie
i ponowne subskrypcje. Dodano także odpytywanie awaryjne co 3 sekundy dla
aktualnie widocznego kanału serwerowego albo DM; pobiera tylko nowe
wiadomości od ostatniego `created_at`. Zmiany trzeba sprawdzić po
wdrożeniu. Jeśli odpytywanie zwraca błąd albo log zdarzenia nie pojawi
się po wysłaniu wiadomości, sprawdź publikację Realtime i polityki RLS
w Supabase.

### C. Lista znajomych --- pasek i avatary

Użytkownik wcześniej pracował nad CSS avatara w liście znajomych: -
klasa `.dm-friend-avatar`; - tekst litery jest renderowany jako
`<span>`; - dodano/odtwarzano override:

``` css
.dm-friend-avatar > span {
  font-size: 18px !important;
  line-height: 1;
  font-weight: 700;
}
```

Użytkownik potwierdził, że przywrócił wcześniejszy kod. - Użytkownik
zdecydował na razie pozostawić rozmiar avatarów bez dalszych zmian. -
Później chciał wydłużyć pasek znajomego w lewo. Zaproponowano CSS:

``` css
.dm-friend-item {
  margin-left: -12px;
  width: calc(100% + 12px);
}
```

Nie ma jednoznacznego potwierdzenia, czy wkleił ten kod. Sprawdź CSS
przed zakładaniem, że jest obecny. - W CSS znaleziono:

``` css
.dm-friend-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
```

``` css
.dm-pending-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 43px;
  margin-bottom: 6px;
  padding: 0 11px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.025);
  transition: background 0.18s ease, border-color 0.18s ease;
}
```

``` css
.dm-people-content {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
```

### D. Bieżące optymalizacje

-   Upload nowego avatara w `App.jsx` kadruje obraz centralnie do kwadratu
    256 × 256 i zapisuje jako WebP. CSS wymusza kwadratowe kontenery i
    `object-fit: cover`; użytkownik potwierdził, że proporcje avatarów są
    poprawione. GIF-y są blokowane w selektorze i funkcji uploadu.
-   Historia DM pobiera ostatnie 50 wiadomości, a przycisk „Załaduj
    starsze wiadomości” dociąga wcześniejsze partie. Pozycja przewijania
    jest zachowywana. Wyszukiwanie w otwartej rozmowie pobiera dopasowania
    z całej historii. Stronicowanie wymaga sprawdzenia w przeglądarce.

## 6. Blokowanie użytkowników --- częściowa integracja Supabase

Utworzono w Supabase tabelę `public.user_blocks` z: - `blocker_id uuid`
→ `auth.users(id)`, - `blocked_id uuid` → `auth.users(id)`, -
`created_at timestamptz`, - kluczem głównym
`(blocker_id, blocked_id)`, - check `blocker_id <> blocked_id`, -
włączonym RLS, - politykami select/insert/delete ograniczonymi do
`auth.uid() = blocker_id`.

Funkcja `toggleBlockedUser` została zmieniona na asynchroniczną: -
przyjmuje tag użytkownika, - odnajduje znajomego po
`friends.find(item => item.tag === userTag)`, - używa `friend.userId`
jako UUID, - zapisuje/usuwia blokadę w `user_blocks`, - aktualizuje
`blockedUsers` przechowujące tagi.

Dodano trigger na `public.direct_messages`, który blokuje INSERT
wiadomości, jeżeli odbiorca zablokował nadawcę:

``` sql
create or replace function public.prevent_blocked_dm()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.user_blocks
    where blocker_id = new.receiver_id
      and blocked_id = new.sender_id
  ) then
    raise exception 'Nie możesz wysłać wiadomości do tego użytkownika.';
  end if;

  return new;
end;
$$;

create trigger prevent_blocked_dm_trigger
before insert on public.direct_messages
for each row
execute function public.prevent_blocked_dm();
```

Sprawdź, czy SQL faktycznie został wykonany w Supabase i czy trigger
istnieje, zanim opierzesz na nim kolejne zmiany.

W `sendDMMessage()`: - lokalna kontrola
`blockedUsers.includes(activeDmId)` blokuje wysyłanie do osoby, którą
aktualny użytkownik sam zablokował; - przy błędzie insert sprawdzana
jest wiadomość wyjątku `Nie możesz wysłać wiadomości`, a UI pokazuje
„Ten użytkownik Cię zablokował."; - w efekcie zależnym od
`session?.user?.id` ładowane są blokady z `user_blocks` i profile
użytkowników z `profiles`, mapowane do tagów `@username`.

To rozwiązanie wymaga dalszych testów i nie należy bez sprawdzenia
twierdzić, że jest w pełni gotowe.

## 7. Historyczne pułapki w kodzie

W przeszłości pojawiały się błędy: - `settings is not defined`, -
`Illegal return statement`, - niedopasowane tagi JSX (`div`) w dużym
komponencie, - `Cannot access currentUserId before initialization`, -
`category` / `categoryId is not defined`, - `Invalid hook call` po
umieszczeniu `useState` poza komponentem `App`.

Dlatego: - hooki React (`useState`, `useEffect`, `useRef`) muszą być
wywoływane na najwyższym poziomie komponentu/hooka, nie wewnątrz
warunków ani poza komponentem; - pilnuj dokładnego bilansu nawiasów i
tagów JSX; - nie przenoś dużych bloków kodu bez potrzeby; - po każdej
zmianie sprawdzaj błędy kompilacji i konsolę przeglądarki.

## 8. Dane i klucze localStorage, które występowały w projekcie

Przykładowe klucze: - `precord_servers` - `precord_active_server` -
`precord_active_channel` - `precord_active_navigation` -
`precord_username` - `precord_description` - `precord_avatar` -
`precord_status` - `precord_settings` - `precord_server_emojis` -
`precord_user_id` - `precord_unique_username` - klucze dotyczące DM i
znajomych - `precord_blocked_users`

Nie usuwaj ani nie zmieniaj nazw kluczy bez sprawdzenia migracji i
zależności.

## 9. Kierunek dalszego rozwoju

Aktualne TODO:

1. Dodać widoczne powiadomienia przy serwerach i DM-ach oraz dźwięk
   powiadomienia. Użytkownik ma przygotowany plik dźwiękowy; sprawdzić,
   gdzie znajduje się w projekcie.
2. Jeśli wróci problem z opóźnioną synchronizacją, sprawdzić odbiór
   zdarzeń Realtime, publikację i RLS w Supabase. Użytkownik potwierdził,
   że obecnie aplikacja działa.

Użytkownik potwierdził 14.12.2026, że stronicowanie i wyszukiwanie
historii DM działają oraz że blokowanie użytkowników działa. Później
kontynuować dopracowywanie WWW; desktop i mobile pozostają planami na
przyszłość.

## 10. Jak odpowiadać użytkownikowi

-   Rozmawiaj po polsku.
-   Bądź konkretny, spokojny i życzliwy.
-   Nie zasypuj użytkownika długą listą zmian, jeśli można zrobić jedną.
-   Nie twierdź, że coś działa, jeśli użytkownik tego nie przetestował
    lub nie potwierdził.
-   Nie zakładaj, że Codex zna historię rozmów --- ten plik jest źródłem
    kontekstu, ale rzeczywisty kod jest nadrzędny.
-   Przed zmianą przeczytaj odpowiedni plik i sprawdź, czy proponowany
    kod już istnieje.
-   Jeśli fragment w tym pliku różni się od aktualnego kodu, zaufaj
    aktualnym plikom i poinformuj użytkownika o rozbieżności.
