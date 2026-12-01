# Warun — test Strava API

Minimalna aplikacja potwierdzająca, że logowanie OAuth działa i że można pobrać profil zawodnika z Strava API. Sekret klienta jest używany wyłącznie po stronie serwera.

## Wymagania

- Node.js 20.6 lub nowszy
- Aplikacja utworzona w [ustawieniach Strava API](https://www.strava.com/settings/api)

## Konfiguracja

1. W panelu Strava API skopiuj `Client ID` i `Client Secret`.
2. Ustaw `Authorization Callback Domain` na `localhost` dla lokalnego testu.
3. Skopiuj `.env.example` do `.env` i wpisz dane aplikacji:

   ```sh
   cp .env.example .env
   ```

   W `.env` ustaw `STRAVA_CLIENT_ID` i `STRAVA_CLIENT_SECRET`. Nie publikuj pliku `.env` ani sekretu klienta.
4. Uruchom serwer:

   ```sh
   npm start
   ```

5. Otwórz `http://localhost:3000`, kliknij **Połącz ze Strava** i zaakceptuj dostęp do odczytu.

Po powrocie aplikacja wymienia kod OAuth na token po stronie serwera i wykonuje żądanie `GET /api/v3/athlete`. Sukces pokaże profil oraz ID zawodnika. Token nie jest wysyłany do przeglądarki ani zapisywany przez aplikację.

## Inny adres

Jeśli testujesz na serwerze lub przez tunel HTTPS, ustaw `BASE_URL` na publiczny adres i skonfiguruj jego domenę jako `Authorization Callback Domain` w panelu Strava. Adres callback wyświetli się w konsoli serwera; musi być zgodny z adresem skonfigurowanym dla aplikacji.
