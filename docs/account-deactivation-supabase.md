# Dezaktywacja i przywracanie konta

Przycisk w ustawieniach wywołuje `deactivate-account` bez przekazywania identyfikatora użytkownika. Funkcja sprawdza sesję, zapisuje `profiles.is_deleted = true`, wylogowuje wszystkie sesje i blokuje logowanie przez Supabase Auth. Odpowiada `completed` dopiero po zakończeniu tych operacji.

### Stany konta i wznawianie (migracja `20261205120000`)

| Stan | `is_deleted` | `deactivation_completed_at` | `restoration_started_at` |
| --- | --- | --- | --- |
| `active` | false | — | — |
| `deactivating` | true | pusty | pusty |
| `deactivated` | true | ustawiony | pusty |
| `restoring` | true | — | ustawiony |

Kroki funkcji: rozpoczęcie lub wznowienie (od tej chwili RLS blokuje dane) → wylogowanie wszystkich sesji → blokada w Auth → potwierdzenie.

- **Wznawianie:** każdy krok jest idempotentny, a ponowne wywołanie dokańcza dezaktywację w stanie `deactivating`. Wcześniej ponowna próba kończyła się błędem „Active profile not found” i konto zostawało w połowie: dane były zablokowane, a logowanie nadal działało.
- **Wylogowanie:** jest wykonywane „best effort”. Dane i tak blokuje RLS, a zablokowany użytkownik nie odświeży sesji.
- **Blokada i potwierdzenie:** są ponawiane do 3 razy.
- **Odpowiedzi funkcji:**
  - `200 completed` — dezaktywacja zakończona;
  - `202 pending` — dane już zablokowane, brakuje blokady w Auth albo potwierdzenia; wywołanie można bezpiecznie powtórzyć;
  - `401`/`409`/`500` `not_started` — nic nie zmieniono.
- **Aplikacja:**
  - przy `pending` ponawia wywołanie raz;
  - jeśli odpowiedź jest niejednoznaczna (np. zerwane połączenie), sprawdza stan konta przez RPC `my_account_state()`;
  - przy logowaniu na konto w stanie `deactivating` dokańcza dezaktywację i zamyka sesję, zamiast zostawiać użytkownika „zalogowanego w Auth, wylogowanego w sklepie”.

### Dokończenie zawieszonych dezaktywacji

```sh
node scripts/finish-deactivation.mjs --list        # konta w stanie deactivating dłużej niż 10 minut
node scripts/finish-deactivation.mjs <user-uuid>   # blokada w Auth + potwierdzenie (idempotentne)
node scripts/finish-deactivation.mjs --all
```

Skrypt wymaga tych samych zmiennych co `restore-account.mjs`. Konta w trakcie przywracania są pomijane przez bazę. Konto i zamówienia pozostają w bazie. `deleted_at` zapisuje czas dezaktywacji; nie jest to automatyczna polityka retencji ani trwałe usunięcie danych.

Polityki RLS sprawdzają status konta i istnienie sesji po stronie bazy. Przywrócenie aktualizuje `sessions_valid_after`, więc nawet sesja powstała w trakcie przywracania nie odzyskuje dostępu. Zwykły klient nie może zmieniać pól blokady. Funkcja `send-order-email` sprawdza zamówienie przez RLS i wymaga, by należało do zalogowanego użytkownika; treść pochodzi z zamówienia w bazie, a wiadomość trafia wyłącznie na zweryfikowany adres e-mail konta w Supabase Auth (nie na adres wpisany w formularzu). Potwierdzenie można wysłać tylko raz i tylko w ciągu godziny od złożenia zamówienia. Dozwolone źródła przeglądarkowe ustawia sekret `ALLOWED_ORIGINS` (lista rozdzielona przecinkami); bez niego funkcja przyjmuje wyłącznie lokalny serwer Vite.

## Wdrożenie

**Migracja `20261205120000_resumable_account_deactivation.sql` musi trafić do bazy przed nową wersją `deactivate-account`** — funkcja woła `begin_or_resume_account_deactivation`. Stara wersja funkcji działa z nową migracją bez zmian (`complete_account_deactivation` stała się tylko idempotentna).


W projekcie produkcyjnym TechniShop migracja `20261104210428` oraz funkcje `deactivate-account` i `send-order-email` zostały wdrożone 4 listopada 2026 r. Migracji nie należy stosować ponownie w tym projekcie. Interfejs pozostaje w PR-ze #11 do czasu jego zmergowania i wdrożenia aplikacji.

Migracja `supabase/migrations/20261104210428_account_deactivation.sql` zakłada istniejący schemat TechniShop (`profiles`, `orders`, `cart_items`, `admin_users`, `Product`) i obecne polityki RLS. Nie jest kompletną migracją całej bazy. Przed wdrożeniem porównaj aktualny schemat, granty, polityki i inne punkty dostępu z migracją. Sprawdź też, czy nie dodano nowych tabel, polityk Storage ani funkcji serwerowych, które należy objąć tym samym zabezpieczeniem. Nie nadpisuj istniejących funkcji bez porównania ich aktualnego kodu.

1. W izolowanym środowisku sprawdź migrację i obie funkcje, w tym logowanie hasłem i OAuth, odświeżanie sesji, stare JWT, uprawnienia administratora i proces przywracania.
2. Zaplanuj odwrócenie zmian i dostęp awaryjny. Upewnij się, że w Auth są dostępne sesje istniejących użytkowników: polityki wymagają prawidłowego `session_id` z JWT i rekordu w `auth.sessions`.
3. Wdróż uaktualnioną funkcję `send-order-email`, migrację oraz `deactivate-account` z weryfikacją JWT; dopiero po potwierdzeniu działania udostępnij interfejs. Klucz `service_role` pozostaje wyłącznie w zaufanym środowisku.
4. Przed włączeniem dla klientów ustal zasady retencji, żądań usunięcia danych i obsługi przywracania. Dezaktywacja konta nie musi sama w sobie spełniać wszystkich takich żądań.

## Przywrócenie przez zaufanego operatora

Przywrócenie wymaga **zarówno** odblokowania w Auth, jak i zmiany statusu w bazie. Nie wystarczy ręcznie ustawić `is_deleted = false`. W zaufanym środowisku ustaw zmienne `TECHNISHOP_SUPABASE_URL` i `TECHNISHOP_SUPABASE_SERVICE_ROLE_KEY`, a następnie uruchom `node scripts/restore-account.mjs <user-uuid>`. Nie zapisuj klucza w repozytorium ani nie podawaj go przeglądarce.

Skrypt przyjmuje tylko konto z potwierdzoną dezaktywacją. Zabezpiecza jednoczesne próby, odblokowuje Auth, zmienia status i pozostawia starsze sesje zablokowane. W razie błędu stara się ponownie zablokować Auth; jeśli proces zostanie przerwany, konto może wymagać ręcznego uzgodnienia. Przed wznowieniem sprawdź `is_deleted`, `deactivation_completed_at`, `restoration_started_at` i blokadę w Auth. Nie uruchamiaj równocześnie innych operacji na tym koncie. Pole `restoration_started_at` pozostawione po przerwaniu operacji wymaga interwencji zaufanego operatora.

Jeśli `is_deleted = true`, a `deactivation_completed_at` jest puste (stan `deactivating`), dezaktywacja nie została potwierdzona. Konto jest odcięte od danych przez RLS. Dokończ je skryptem `scripts/finish-deactivation.mjs` (patrz wyżej) albo poczekaj, aż użytkownik spróbuje się zalogować — aplikacja wtedy sama ją dokończy.

## Lokalne testy

Logika kroków funkcji (`supabase/functions/deactivate-account/flow.ts`) ma testy jednostkowe w `npm test`, a funkcje SQL wznawiania — test na PGlite: `node supabase/tests/deactivation-recovery.mjs` (bez Dockera).


`supabase/tests/local_base_fixture.sql` odtwarza wyłącznie minimalny schemat testowy i nie zawiera danych produkcyjnych. Na pustej lokalnej bazie Supabase zastosuj ten fixture, a następnie migrację; uruchom `npx supabase functions serve` i `node supabase/tests/account-deactivation.mjs`. Test tworzy wyłącznie konta `example.invalid`, sprawdza uprawnienia, dezaktywację, blokadę logowania i sesji, zachowanie zamówienia, wpływ na drugie konto, błąd Auth oraz przywrócenie, po czym usuwa dane testowe. Nie wysyła wiadomości.

Test lokalny nie zastępuje testu rzeczywistego logowania OAuth ani kontroli schematu i konfiguracji projektu przed wdrożeniem. W panelu administratora istnieje też lokalny fallback uwierzytelniania; nie wolno używać go do przywracania kont.
