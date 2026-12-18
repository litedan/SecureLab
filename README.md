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
│   ├── Dockerfile          # образ песочницы студента (без target.py и ответов)
│   ├── Dockerfile.target   # отдельный образ учебного узла target
│   ├── build.sh            # сборка обоих образов
│   ├── target.py           # target: SSH 2222, HTTP 8080, MySQL 3306
│   ├── checks/             # port_scan, http_headers, hidden_path, service_banners
│   ├── check.sh            # совместимость: проверка портов
│   └── bashrc              # приглашение и подсказки в терминале
├── nginx/nginx.conf        # конфиг для внешнего Nginx (опционально)
├── docker-compose.yml
├── .env.example
├── .gitattributes          # LF для shell-скриптов (важно для Windows)
└── README.md
```

## Быстрый старт

Проект запускается одинаково на Windows, Linux и macOS — нужен только Docker
с плагином Compose v2. Все команды ниже выполняются из корня репозитория.

### Что понадобится

- **Windows** — Docker Desktop с backend'ом **WSL 2**;
- **Linux** — Docker Engine и плагин `docker compose` (v2, не старый `docker-compose`);
- **macOS** — Docker Desktop;
- свободный порт `8080` для веб-интерфейса (меняется через `APP_PORT`);
- Git и, для локальной разработки без Docker, Python 3.12 и Node.js 20.

Проверка, что Docker готов:

```bash
docker run --rm hello-world
docker compose version
```

### 1. Создать `.env`

**Windows (PowerShell):**

```powershell
Copy-Item .env.example .env
```

**Linux / macOS:**

```bash
cp .env.example .env
```

Откройте `.env` и заполните как минимум `SECRET_KEY`, `JWT_SECRET_KEY`,
`ADMIN_PASSWORD` (а также смените `POSTGRES_PASSWORD`): пустые значения из
`.env.example` не дадут запустить Compose. Для локальной разработки можно явно
поставить `ALLOW_INSECURE_DEFAULTS=true` и оставить dev-значения. Стойкий
секрет можно сгенерировать так:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
# или без Python:
openssl rand -base64 48
```

### 2. Собрать и запустить

```bash
docker compose up --build -d
```

Что происходит по порядку:

1. `db` (PostgreSQL 16) проходит healthcheck;
2. `sandbox-builder` собирает образы `securelab/sandbox:latest` и `securelab/target:latest`;
3. `backend` проверяет секреты, применяет схему БД, создаёт администратора и стартует Gunicorn;
4. `frontend` (Nginx) начинает отдавать интерфейс.

### 3. Проверить и открыть

```bash
docker compose ps                 # сервисы должны быть running / healthy
docker compose logs -f backend    # логи backend (Ctrl+C для выхода)
curl http://localhost:8080/api/health
```

> В Windows PowerShell `curl` — это алиас `Invoke-WebRequest`; пишите `curl.exe`,
> если нужны флаги из примеров ниже.

Откройте <http://localhost:8080> и войдите администратором с данными из `.env`
(`ADMIN_EMAIL` / `ADMIN_PASSWORD`). Новые пользователи через регистрацию
получают роль **student**.

### Остановка и очистка

```bash
docker compose down       # остановить; данные PostgreSQL сохранятся
docker compose down -v    # остановить и удалить том с базой
docker compose ps -a      # все контейнеры проекта, включая остановленные
```

### Особенности Windows

- Запустите Docker Desktop и дождитесь статуса **Docker Engine is running**.
  Иначе compose упадёт с ошибкой вида
  `failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`.
- Включите WSL 2 backend (Settings → General → Use the WSL 2 based engine):
  без него не работает монтирование `/var/run/docker.sock` и управление
  контейнерами песочниц.
- Запускайте проект с диска `C:` либо из файловой системы WSL. UNC-пути
  (`\\wsl$\...`, сетевые диски) Docker Desktop не монтирует в контейнеры.
- Shell-скрипты должны иметь LF-переводы строк; это закреплено в `.gitattributes`.
  Если в старом клоне backend падает с
  `exec /app/entrypoint.sh: no such file or directory`, выполните
  `git add --renormalize .` и пересоберите образы (см. «Диагностика»).
- Команды из раздела «Обслуживание» для Linux (`xargs -r`) в PowerShell не
  работают — там приведены отдельные варианты.

### Особенности Linux

- Добавьте пользователя в группу `docker`, иначе понадобится `sudo`:

  ```bash
  sudo usermod -aG docker "$USER"
  # выйдите из сессии и войдите снова, затем проверьте: docker ps
  ```

- Нужен именно плагин Compose v2: `docker compose ...`.
  Инструкция — <https://docs.docker.com/compose/install/linux/>.
- Backend монтирует `/var/run/docker.sock`. В rootless-режиме сокет находится
  в `/run/user/<uid>/docker.sock` — либо используйте обычный Docker Engine,
  либо измените volume в `docker-compose.yml`.
- При активном SELinux может потребоваться суффикс `:z` у bind-mount'ов
  (`./sandbox:/sandbox:ro,z`).

### Пересборка после изменений

`docker compose up -d` **не пересобирает** образы. После правок в коде:

```bash
docker compose build backend frontend
docker compose up -d --force-recreate backend frontend
```

Если менялся `sandbox/`, пересоберите образ песочницы:

```bash
docker compose run --rm sandbox-builder
```

После этого перезапустите песочницу в интерфейсе задания: уже созданные
контейнеры студентов продолжают использовать старый образ.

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

Проверка задания выполняется внутри контейнера песочницы через `docker exec`
от имени `root`: скрипты лежат в read-only части образа и доступны только root
(`chmod 700`), поэтому пользователь `student` не может их прочитать. Ожидаемые
ответы и `target.py` не входят в студенческий образ: узел-цель собирается из
отдельного `sandbox/Dockerfile.target` в образ `securelab/target:latest`.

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
| POST | `/api/auth/logout` | access JWT или refresh-cookie | Отзыв токенов и удаление cookie (работает и с истёкшим access) |
| GET | `/api/auth/me` | access JWT | Текущий пользователь |
| GET | `/api/scenarios` | access JWT | Список сценариев с прогрессом |
| GET | `/api/scenarios/<slug>` | access JWT | Сценарий, инструкция и история попыток |
| POST | `/api/scenarios/<slug>/check` | access JWT | Запуск проверки и сохранение результата |
| GET | `/api/profile` | access JWT | Профиль, агрегированная статистика и последние 10 попыток |
| GET | `/api/sandbox` | access JWT | Статус песочницы: `stopped`/`running`/`unavailable` |
| POST | `/api/sandbox/start` | access JWT | Создать/пересоздать песочницу |
| POST | `/api/sandbox/stop` | access JWT | Удалить контейнеры и сеть пользователя |
| POST | `/api/sandbox/terminal-token` | access JWT | Ставит httpOnly-cookie с тикетом WebSocket-терминала |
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
ws://<host>/ws/terminal?cols=<cols>&rows=<rows>
```

- Тикет — access-JWT со `scope: terminal`, живёт `TERMINAL_TOKEN_SECONDS` (60 с)
  и передаётся только в httpOnly-cookie `securelab_terminal` с путём
  `/ws/terminal`; в URL токен не попадает. На обычных API-эндпоинтах такой
  токен отклоняется.
- `cols`/`rows` — размер xterm.js; backend выставляет их PTY через `exec_resize`,
  а при изменении окна браузер присылает управляющий кадр с новым размером.
- Тикет выдаётся только при запущенной песочнице.
- Origin проверяется по списку `CORS_ORIGINS`.
- Сообщения — UTF-8 текст; ввод пользователя уходит в stdin bash, вывод возвращается в xterm.js.
- Nginx проксирует `/ws/` с заголовками `Upgrade`/`Connection` и не пишет
  access-лог для этого location.

Пример проверки через `curl` (cookie-jar):

```bash
# Логин: сервер устанавливает httpOnly-cookie. Подставьте данные из .env.
curl -s -c cookies.txt -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"<ADMIN_EMAIL>","password":"<ADMIN_PASSWORD>"}'

# Дальше cookie отправляется автоматически.
curl -s -b cookies.txt -X POST http://localhost:8080/api/sandbox/start
curl -s -b cookies.txt -X POST http://localhost:8080/api/scenarios/port-scan/check
curl -s -b cookies.txt http://localhost:8080/api/admin/stats
```

## Локальная разработка без Docker

Docker всё равно нужен для самой песочницы; без него работают авторизация,
задания и остальной API.

### Backend

Создание окружения:

```bash
cd backend
python -m venv .venv
```

Активация:

**Windows (PowerShell):**

```powershell
.venv\Scripts\Activate.ps1
```

Если PowerShell блокирует скрипты:
`Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`.

**Linux / macOS:**

```bash
source .venv/bin/activate
```

Установка и запуск — одинаково:

```bash
pip install -r requirements-dev.txt
flask --app wsgi:app init-db
flask --app wsgi:app run --debug
```

Без переменной `DATABASE_URL` используется SQLite
(`backend/instance/securelab.db`); это удобно для отладки. Чтобы проверить
что-то на PostgreSQL, проще запустить БД из compose и опубликовать порт
`5432` в `docker-compose.yml`.

Для работы песочницы нужен запущенный Docker daemon и собранные образы:

```bash
sh ./sandbox/build.sh
# или вручную:
docker build -t securelab/sandbox:latest ./sandbox
docker build -f ./sandbox/Dockerfile.target -t securelab/target:latest ./sandbox
```

Если Docker недоступен, API песочницы вернёт `503 sandbox_unavailable`,
а интерфейс покажет соответствующее состояние — авторизация и остальной API
продолжают работать.

### Frontend

```bash
cd frontend
npm ci        # или npm install
npm run dev
```

Vite проксирует `/api` и `/ws` на `http://localhost:5000` (см. `vite.config.js`),
поэтому терминал работает и в режиме разработки. Если backend недоступен,
появится ошибка в консоли браузера.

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
| `ALLOW_INSECURE_DEFAULTS` | `false` | Разрешает запуск с dev-секретами только для локальной разработки |
| `SECRET_KEY` | — | Секрет Flask; dev-значение запрещено без `ALLOW_INSECURE_DEFAULTS=true` |
| `JWT_SECRET_KEY` | — | Подпись JWT; dev-значение запрещено без `ALLOW_INSECURE_DEFAULTS=true` |
| `JWT_ACCESS_TOKEN_MINUTES` | `15` | Время жизни access-токена |
| `JWT_REFRESH_TOKEN_DAYS` | `7` | Время жизни refresh-токена |
| `JWT_COOKIE_SECURE` | `false` | `true` только при работе по HTTPS |
| `JWT_COOKIE_SAMESITE` | `Lax` | SameSite для auth-cookie |
| `CORS_ORIGINS` | localhost/127.0.0.1:5173 и :8080 | Разрешённые Origin (в т.ч. для WebSocket) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | — | Первый администратор при `init-db`; `Admin12345` запрещён без dev-флага |
| `AUTO_CREATE_DB` | `true` | Автосоздание схемы БД при старте |
| `AVATAR_MAX_BYTES` | `4194304` | Максимальный размер аватара (Nginx пропускает до `5m`) |
| `APP_PORT` | `8080` | Внешний порт Nginx |
| `SANDBOX_IMAGE` | `securelab/sandbox:latest` | Образ песочницы |
| `TARGET_IMAGE` | `securelab/target:latest` | Образ учебного узла-цели |
| `SANDBOX_MEMORY_LIMIT` | `256m` | Лимит памяти контейнера студента |
| `SANDBOX_CPU_LIMIT` | `0.5` | Лимит CPU (в ядрах) |
| `TERMINAL_TOKEN_SECONDS` | `60` | Время жизни тикета терминала |
| `SANDBOX_IDLE_TIMEOUT_SECONDS` | `1800` | Простой, после которого песочница останавливается |
| `SANDBOX_JANITOR_INTERVAL_SECONDS` | `60` | Период фоновой проверки |
| `SANDBOX_JANITOR_ENABLED` | `true` | Включение фонового janitor-а |
| `GUNICORN_WORKERS` | `2` | Число процессов Gunicorn |
| `GUNICORN_THREADS` | `64` | Число потоков на процесс (нужно для WebSocket) |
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
Запуск, остановка и очистка одного пользователя сериализуются per-user
блокировкой (advisory lock в PostgreSQL); при занятости API возвращает
`409 sandbox_busy`. Те же действия доступны админу в разделе **Песочницы**.

## Обслуживание

```bash
# Логи backend
docker compose logs -f backend

# Пересобрать образ песочницы после изменения sandbox/
docker compose run --rm sandbox-builder

# Принудительно запустить очистку простаивающих песочниц через админский API
curl -b cookies.txt -X POST http://localhost:8080/api/admin/sandboxes/cleanup \
  -H "Content-Type: application/json" -d '{"force": false}'
```

Удаление всех песочниц пользователей (контейнеры + сети по меткам):

**Linux / macOS:**

```bash
docker ps -aq --filter "label=securelab.managed=true" | xargs -r docker rm -f
docker network ls -q --filter "label=securelab.managed=true" | xargs -r docker network rm
```

**Windows (PowerShell):**

```powershell
docker ps -aq --filter "label=securelab.managed=true" |
  ForEach-Object { docker rm -f $_ }
docker network ls -q --filter "label=securelab.managed=true" |
  ForEach-Object { docker network rm $_ }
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
| `exec /app/entrypoint.sh: no such file or directory` | Файл попал в образ с CRLF. Выполните `git add --renormalize .`, затем `docker compose build --no-cache backend`. В `backend/Dockerfile` уже есть `sed`-нормализация. |
| `bash: $'\r': command not found` в терминале | CRLF в `sandbox/bashrc`. Пересоберите образ песочницы (`docker compose run --rm sandbox-builder`) и перезапустите песочницу. |
| `failed to connect to the docker API at npipe://...` | Не запущен Docker Desktop (Windows). Запустите его и дождитесь статуса **Docker Engine is running**. |
| `permission denied` при `docker ...` (Linux) | Пользователь не в группе `docker`: `sudo usermod -aG docker "$USER"` и повторный вход в сессию. |
| `sandbox_unavailable: Docker недоступен` | Docker daemon не запущен или контейнеру backend не смонтирован `/var/run/docker.sock`. Запустите Docker Desktop / Engine и выполните `docker compose up -d`. |
| `образ securelab/sandbox не найден` | Образ не собрался. Выполните `docker compose up --build sandbox-builder` или `docker build -t securelab/sandbox:latest ./sandbox`. |
| Терминал пишет «соединение закрыто» | Проверьте, что песочница запущена и Nginx проксирует `/ws/` с `Upgrade`. В dev-режиме Vite проксирует `/ws` сам. |
| `permission denied /var/run/docker.sock` | Entrypoint backend добавляет `appuser` в группу сокета автоматически. Если используется кастомный образ, убедитесь, что entrypoint запускается от root и вызывает `setpriv`. |
| После входа API отвечает 401 | При работе по HTTP установите `JWT_COOKIE_SECURE=false`; при HTTPS — `true`. Проверьте, что браузер принимает cookie (`SameSite=Lax`). |
| Песочница исчезла без действий | Сработал janitor: простой превысил `SANDBOX_IDLE_TIMEOUT_SECONDS`. Увеличьте таймаут или откройте терминал заново. |
| В меню нет «Админки» | Пользователь не имеет роль `admin`. Назначьте роль через `flask create-admin` или в панели администратора. |
| Порт 8080 занят | Измените `APP_PORT` в `.env`. |
| Кириллица в `docker exec` выглядит некорректно | Это кодировка консоли Windows; в браузере xterm.js текст отображается в UTF-8. |
