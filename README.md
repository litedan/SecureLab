# SecureLab

Интерактивный симулятор для обучения основам сетевой безопасности (MVP).

Текущий этап — **Docker-песочница, веб-терминал, автопроверка, cookie-сессии,
автоочистка и админ-панель**: React-фронтенд, Flask API с JWT, PostgreSQL,
Nginx и Docker Compose. Студент запускает изолированный контейнер, работает
в браузерном терминале (xterm.js + WebSocket) и проходит один из четырёх
учебных сценариев.

Интерфейс оформлен в тёмной теме — почти чёрный фон, красные кнопки и акценты —
с анимированной главной страницей, отдельным списком заданий и личным кабинетом.

## Возможности

- Регистрация и вход по email/паролю, роли `student`/`admin`.
- Access- и refresh-JWT хранятся в **httpOnly-cookie**; JavaScript не имеет
  доступа к токенам, refresh-токен ротируется. Рядом ставится несекретный
  маркер `securelab_session`, чтобы клиент не делал запрос профиля без сессии.
- Одна изолированная Docker-сеть на пользователя (`internal: true`) без выхода в интернет.
- Контейнер-песочница с инструментами (`nmap`, `bash`, `curl`, `nc`) и учебный узел `target`.
- Интерактивный bash в браузере: xterm.js → WebSocket → Docker exec.
- Четыре сценария: сканирование портов, HTTP-заголовки, скрытый путь в
  `robots.txt`, баннеры SSH/MySQL.
- Проверка задания bash-скриптом внутри контейнера, результат и история попыток в PostgreSQL.
- Автоматическая остановка песочниц, простаивающих дольше заданного таймаута
  (janitor + `SandboxSession`).
- Админ-панель: статистика, пользователи, CRUD сценариев, список и остановка песочниц.

## Стек

| Слой | Технологии |
| --- | --- |
| Frontend | React 18, Vite, React Router, Axios, xterm.js |
| Backend | Python 3.12, Flask 3, Flask-JWT-Extended, Flask-Sock, SQLAlchemy, Docker SDK |
| БД | PostgreSQL 16 |
| Инфраструктура | Docker, Docker Compose, Nginx, Gunicorn (gthread) |

## Структура

```
SecureLab/
├── backend/
│   ├── app/
│   │   ├── api/            # auth, health, scenarios, sandbox, profile, admin
│   │   ├── models/         # User, TokenBlocklist, Scenario, Submission, SandboxSession
│   │   ├── services/       # sandbox.py, sessions.py, janitor.py
│   │   ├── ws/             # terminal.py — WebSocket-мост к Docker exec
│   │   ├── utils/          # валидация, декораторы ролей
│   │   ├── cli.py          # init-db, create-admin
│   │   ├── seed.py         # 4 учебных сценария
│   │   ├── config.py
│   │   ├── extensions.py
│   │   └── __init__.py     # фабрика приложения
│   ├── tests/              # pytest: auth, scenarios, sandbox, profile, admin, janitor
│   ├── Dockerfile
│   ├── entrypoint.sh
│   ├── requirements.txt
│   └── wsgi.py
├── frontend/
│   ├── src/
│   │   ├── api/            # axios-клиент: cookie-сессия и авто-refresh
│   │   ├── components/     # AppHeader, TerminalPanel, ProtectedRoute, иконки
│   │   ├── context/        # AuthContext
│   │   ├── layouts/        # AuthLayout
│   │   └── pages/          # Home, Tasks, Task, Profile, Login, Register, Admin, NotFound
│   ├── Dockerfile          # multi-stage: Vite build -> Nginx
│   ├── nginx.conf          # проксирование /api и /ws
│   └── vite.config.js
├── sandbox/
│   ├── Dockerfile          # образ песочницы и учебного узла
│   ├── target.py           # target: SSH 2222, HTTP 8080, MySQL 3306
│   ├── checks/             # port_scan, http_headers, hidden_path, service_banners
│   ├── check.sh            # совместимость: проверка портов
│   └── bashrc              # приглашение и подсказки в терминале
├── nginx/nginx.conf        # конфиг для внешнего Nginx (опционально)
├── docker-compose.yml
├── .env.example
└── README.md
```

## Быстрый старт

1. Создайте `.env` из примера:

   ```bash
   cp .env.example .env
   ```

   Перед публикацией обязательно поменяйте `SECRET_KEY`, `JWT_SECRET_KEY`,
   пароль PostgreSQL и пароль администратора.

2. Поднимите проект:

   ```bash
   docker compose up --build
   ```

3. Откройте <http://localhost:8080> и войдите демо-администратором
   `admin@securelab.local` / `Admin12345`. Новые пользователи через регистрацию
   получают роль **student**.

При первом запуске сервис `sandbox-builder` собирает образ
`securelab/sandbox:latest`, после чего backend монтирует
`/var/run/docker.sock` и управляет контейнерами через Docker SDK.

> Требуется установленный и запущенный Docker Desktop / Docker Engine
> с поддержкой `docker compose` и доступом к Docker daemon.
> Если порт 8080 занят, задайте `APP_PORT` в `.env`.

## Интерфейс

Оформление — тёмная тема: почти чёрный фон, красные кнопки и акценты, тонкая
сетка и мягкое свечение. На главной странице работает анимация радара и
демонстрационного терминала; при `prefers-reduced-motion: reduce` анимации
отключаются.

| Маршрут | Страница | Назначение |
| --- | --- | --- |
| `/` | Главная | Анимированный обзор приложения, сводка прогресса, ссылки на задания и кабинет |
| `/tasks` | Задания | Список всех сценариев с фильтрами «Все / Решённые / В работе / Не начатые» и общим прогрессом |
| `/tasks/<slug>` | Задание | Условие, запуск песочницы, веб-терминал и проверка ответа |
| `/profile` | Личный кабинет | Профиль, баллы, прогресс по сценариям и последние попытки |
| `/admin` | Админка | Доступна только роли `admin` |

Старый адрес `/dashboard` перенаправляет на главную (`/`).

## Как устроена песочница

На каждого пользователя создаётся отдельная сеть Docker с `internal: true`
(нет выхода в интернет) и два контейнера:

| Контейнер | Роль | Особенности |
| --- | --- | --- |
| `securelab-sandbox-<id>` | рабочее место студента | `bash`, `nmap`, `curl`, `nc`; read-only root, tmpfs для `/home/student` и `/tmp` |
| `securelab-target-<id>` | учебный узел | DNS-алиас `target`, TCP `2222` (SSH), `8080` (HTTP), `3306` (MySQL) |

Учебный узел отдаёт:

- SSH-баннер `SSH-2.0-OpenSSH_9.7p1 ...` на порту `2222`;
- MySQL-баннер `MySQL 8.0.36 ...` на порту `3306`;
- HTTP-сервис на `8080` с заголовком `X-SecureLab-Lesson`,
  `robots.txt` и скрытым путём, в ответе которого есть учебный флаг.

Контейнеры и сети помечены метками `securelab.managed`, `securelab.owner`
и `securelab.role`; по ним backend находит и идемпотентно удаляет ресурсы.
Повторный запуск песочницы пересоздаёт её с нуля.

Ограничения контейнера песочницы:

- `cap_drop: ALL`, `security_opt: no-new-privileges`;
- read-only корневая ФС, запись только в tmpfs;
- лимиты памяти (`SANDBOX_MEMORY_LIMIT`) и CPU (`SANDBOX_CPU_LIMIT`);
- ограничение числа процессов (`pids_limit`);
- запуск от непривилегированного пользователя `student` (uid 1000).

Проверка задания выполняется внутри контейнера песочницы от имени `student`
через `docker exec`, поэтому студент не может подменить проверочный скрипт:
он находится в read-only части образа (`/opt/securelab/checks/*.sh`).

> ⚠️ Монтирование `/var/run/docker.sock` даёт backend права уровня root на хосте.
> Это осознанный компромисс MVP: backend — доверенный компонент, а сам сокет
> не публикуется наружу. В production используйте отдельный Docker-хост,
> rootless Docker или прокси-демон (например, docker-socket-proxy).
> Entrypoint backend автоматически определяет GID сокета и выдаёт к нему доступ
> пользователю `appuser`, после чего сбрасывает root-права.

## Учебные сценарии

Все сценарии выполняются в одной песочнице и используют узел `target`.
Ответ записывается в файл в `/home/student`, после чего нажимается
**Проверить задание** — backend запускает соответствующий bash-скрипт
внутри контейнера и сохраняет попытку в таблице `submissions`.

| Slug | Задание | Файл ответа | Что проверяется |
| --- | --- | --- | --- |
| `port-scan` | Найти открытые TCP-порты (`nmap -sT target`) | `answer.txt` | набор портов `2222 8080 3306` |
| `http-headers` | Найти заголовок `X-SecureLab-Lesson` (`curl -I http://target:8080`) | `http_headers.txt` | значение `SL-HEADER-7f3a9c` |
| `hidden-path` | Разобрать `robots.txt` и открыть скрытый путь | `hidden_path.txt` | флаг `SL{content_discovery_9c1e}` |
| `service-banners` | Получить баннеры SSH и MySQL (`nc target 2222`, `nc target 3306`) | `banners.txt` | `OpenSSH_9.7p1` и `MySQL 8.0.36` |

Пример для первого задания:

```bash
nmap -sT target
echo "ПОРТ1 ПОРТ2 ПОРТ3" > /home/student/answer.txt
```

## API

Базовый префикс — `/api`. Ошибки возвращаются в формате
`{ "message": "...", "code": "...", "fields": { ... } }`.
Браузер аутентифицируется автоматически через httpOnly-cookie.
Заголовок `Authorization: Bearer <access_token>` по-прежнему поддерживается
для CLI и автотестов.

| Метод | Путь | Доступ | Описание |
| --- | --- | --- | --- |
| GET | `/api/health` | публично | Состояние API и БД |
| POST | `/api/auth/register` | публично | Регистрация студента, устанавливает cookie |
| POST | `/api/auth/login` | публично | Вход по email и паролю, устанавливает cookie |
| POST | `/api/auth/refresh` | refresh JWT | Ротация пары токенов в cookie |
| POST | `/api/auth/logout` | access JWT | Отзыв токенов и удаление cookie |
| GET | `/api/auth/me` | access JWT | Текущий пользователь |
| GET | `/api/scenarios` | access JWT | Список сценариев с прогрессом |
| GET | `/api/scenarios/<slug>` | access JWT | Сценарий, инструкция и история попыток |
| POST | `/api/scenarios/<slug>/check` | access JWT | Запуск проверки и сохранение результата |
| GET | `/api/profile` | access JWT | Профиль, агрегированная статистика и последние 10 попыток |
| GET | `/api/sandbox` | access JWT | Статус песочницы: `stopped`/`running`/`unavailable` |
| POST | `/api/sandbox/start` | access JWT | Создать/пересоздать песочницу |
| POST | `/api/sandbox/stop` | access JWT | Удалить контейнеры и сеть пользователя |
| POST | `/api/sandbox/terminal-token` | access JWT | Одноразовый тикет для WebSocket-терминала |
| GET | `/api/admin/stats` | admin | Сводная статистика и последние попытки |
| GET | `/api/admin/users` | admin | Список пользователей и их прогресс |
| PATCH | `/api/admin/users/<id>` | admin | Роль, имя, включение/отключение аккаунта |
| GET | `/api/admin/scenarios` | admin | Все сценарии, включая скрытые |
| POST | `/api/admin/scenarios` | admin | Создать сценарий |
| PATCH | `/api/admin/scenarios/<id>` | admin | Изменить сценарий |
| DELETE | `/api/admin/scenarios/<id>` | admin | Удалить сценарий и его историю |
| GET | `/api/admin/sandboxes` | admin | Сессии и Docker-контейнеры песочниц |
| POST | `/api/admin/sandboxes/<user_id>/stop` | admin | Остановить песочницу пользователя |
| POST | `/api/admin/sandboxes/cleanup` | admin | Очистка по простою (`force: true` — все) |

### WebSocket-терминал

```
ws://<host>/ws/terminal?token=<terminal-ticket>
```

- Тикет — access-JWT со `scope: terminal`, живёт `TERMINAL_TOKEN_SECONDS` (60 с).
- Тикет выдаётся только при запущенной песочнице.
- Origin проверяется по списку `CORS_ORIGINS`.
- Сообщения — UTF-8 текст; ввод пользователя уходит в stdin bash, вывод возвращается в xterm.js.
- Nginx проксирует `/ws/` с заголовками `Upgrade`/`Connection`.

Пример проверки через `curl` (cookie-jar):

```bash
# Логин: сервер устанавливает httpOnly-cookie.
curl -s -c cookies.txt -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@securelab.local","password":"Admin12345"}'

# Дальше cookie отправляется автоматически.
curl -s -b cookies.txt -X POST http://localhost:8080/api/sandbox/start
curl -s -b cookies.txt -X POST http://localhost:8080/api/scenarios/port-scan/check
curl -s -b cookies.txt http://localhost:8080/api/admin/stats
```

## Локальная разработка без Docker

### Backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate
pip install -r requirements-dev.txt
flask --app wsgi:app init-db
flask --app wsgi:app run --debug
```

Без переменной `DATABASE_URL` используется SQLite (`backend/instance/securelab.db`).
Для работы песочницы нужен запущенный Docker daemon и собранный образ:

```bash
docker build -t securelab/sandbox:latest ./sandbox
```

Если Docker недоступен, API песочницы вернёт `503 sandbox_unavailable`,
а интерфейс покажет соответствующее состояние — авторизация и остальной API
продолжают работать.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Vite проксирует `/api` и `/ws` на `http://localhost:5000` (см. `vite.config.js`),
поэтому терминал работает и в режиме разработки.

### Тесты

```bash
cd backend
pytest
```

Покрыты регистрация/вход/refresh/logout с httpOnly-cookie, роли и доступ,
сценарии и проверка заданий (Docker замокан), API песочницы и профиля,
админские эндпоинты и janitor очистки простаивающих сессий.

## Конфигурация

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///securelab.db` | Строка подключения SQLAlchemy |
| `SECRET_KEY` | dev-значение | Секрет Flask |
| `JWT_SECRET_KEY` | = `SECRET_KEY` | Подпись JWT |
| `JWT_ACCESS_TOKEN_MINUTES` | `15` | Время жизни access-токена |
| `JWT_REFRESH_TOKEN_DAYS` | `7` | Время жизни refresh-токена |
| `JWT_COOKIE_SECURE` | `false` | `true` только при работе по HTTPS |
| `JWT_COOKIE_SAMESITE` | `Lax` | SameSite для auth-cookie |
| `CORS_ORIGINS` | localhost/127.0.0.1:5173 и :8080 | Разрешённые Origin (в т.ч. для WebSocket) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | — | Первый администратор при `init-db` |
| `APP_PORT` | `8080` | Внешний порт Nginx |
| `SANDBOX_IMAGE` | `securelab/sandbox:latest` | Образ песочницы |
| `SANDBOX_MEMORY_LIMIT` | `256m` | Лимит памяти контейнера студента |
| `SANDBOX_CPU_LIMIT` | `0.5` | Лимит CPU (в ядрах) |
| `TERMINAL_TOKEN_SECONDS` | `60` | Время жизни тикета терминала |
| `SANDBOX_IDLE_TIMEOUT_SECONDS` | `1800` | Простой, после которого песочница останавливается |
| `SANDBOX_JANITOR_INTERVAL_SECONDS` | `60` | Период фоновой проверки |
| `SANDBOX_JANITOR_ENABLED` | `true` | Включение фонового janitor-а |
| `GUNICORN_WORKERS` | `2` | Число процессов Gunicorn |
| `GUNICORN_THREADS` | `8` | Число потоков на процесс (нужно для WebSocket) |
| `VITE_API_BASE_URL` | `/api` | База API для фронтенда (build arg) |

## Роли

- **student** — проходит задания, видит свой прогресс и историю попыток.
- **admin** — управляет пользователями, сценариями и песочницами; видит
  статистику на странице `/admin`.

Регистрация всегда создаёт `student`. Администратор создаётся через
`init-db` (переменные окружения) или вручную:

```bash
docker compose exec backend flask --app wsgi:app create-admin
```

Все админские роуты защищены декоратором `role_required("admin")`
в `backend/app/utils/decorators.py`.

## Автоочистка песочниц

Каждый запуск, выдача терминального тикета, проверка задания и ввод в
терминале обновляют `last_activity_at` в таблице `sandbox_sessions`.
Фоновый поток (по одному на Gunicorn worker, с PostgreSQL advisory lock)
раз в `SANDBOX_JANITOR_INTERVAL_SECONDS` находит сессии без активности дольше
`SANDBOX_IDLE_TIMEOUT_SECONDS` и удаляет контейнеры и сеть пользователя.
Те же действия доступны админу в разделе **Песочницы**.

## Обслуживание

```bash
# Логи backend
docker compose logs -f backend

# Пересобрать образ песочницы после изменения sandbox/
docker compose up --build sandbox-builder

# Удалить все песочницы пользователей (контейнеры + сети по меткам)
docker ps -aq --filter "label=securelab.managed=true" | xargs -r docker rm -f
docker network ls -q --filter "label=securelab.managed=true" | xargs -r docker network rm

# Принудительно запустить очистку простаивающих песочниц через админский API
curl -b cookies.txt -X POST http://localhost:8080/api/admin/sandboxes/cleanup \
  -H "Content-Type: application/json" -d '{"force": false}'
```

## Ограничения MVP и следующие этапы

- [ ] Alembic-миграции вместо `db.create_all()`.
- [ ] Квоты на количество одновременных песочниц и ресурсы хоста.
- [ ] Периодическая очистка просроченных записей `token_blocklist`.
- [ ] CSRF-защита cookie-аутентификации (сейчас same-origin + JSON-only API).
- [ ] Аудит действий администратора и расширенные метрики.

## Диагностика

| Симптом | Причина и решение |
| --- | --- |
| `sandbox_unavailable: Docker недоступен` | Docker daemon не запущен или контейнеру backend не смонтирован `/var/run/docker.sock`. Запустите Docker Desktop / Engine и выполните `docker compose up -d`. |
| `образ securelab/sandbox не найден` | Образ не собрался. Выполните `docker compose up --build sandbox-builder` или `docker build -t securelab/sandbox:latest ./sandbox`. |
| Терминал пишет «соединение закрыто» | Проверьте, что песочница запущена и Nginx проксирует `/ws/` с `Upgrade`. В dev-режиме Vite проксирует `/ws` сам. |
| `permission denied /var/run/docker.sock` | Entrypoint backend добавляет `appuser` в группу сокета автоматически. Если используется кастомный образ, убедитесь, что entrypoint запускается от root и вызывает `setpriv`. |
| После входа API отвечает 401 | При работе по HTTP установите `JWT_COOKIE_SECURE=false`; при HTTPS — `true`. Проверьте, что браузер принимает cookie (`SameSite=Lax`). |
| Песочница исчезла без действий | Сработал janitor: простой превысил `SANDBOX_IDLE_TIMEOUT_SECONDS`. Увеличьте таймаут или откройте терминал заново. |
| В меню нет «Админки» | Пользователь не имеет роль `admin`. Назначьте роль через `flask create-admin` или в панели администратора. |
| Порт 8080 занят | Измените `APP_PORT` в `.env`. |
| Кириллица в `docker exec` выглядит некорректно | Это кодировка консоли Windows; в браузере xterm.js текст отображается в UTF-8. |
