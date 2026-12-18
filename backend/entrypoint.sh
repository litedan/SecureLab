#!/bin/sh
set -e

# Backend общается с Docker daemon через смонтированный /var/run/docker.sock.
# GID сокета зависит от хоста (Linux: docker, Docker Desktop: root/0), поэтому
# определяем его во время запуска и добавляем пользователя appuser в нужную
# группу, после чего сбрасываем root-права и запускаем приложение от appuser.
if [ "$(id -u)" = "0" ] && [ -S /var/run/docker.sock ]; then
    SOCK_GID="$(stat -c '%g' /var/run/docker.sock 2>/dev/null || true)"
    APP_GID="$(id -g appuser)"

    if [ -n "$SOCK_GID" ] && [ "$SOCK_GID" != "$APP_GID" ]; then
        GROUP_NAME="$(getent group "$SOCK_GID" | cut -d: -f1)"
        if [ -z "$GROUP_NAME" ]; then
            groupadd -g "$SOCK_GID" dockerhost
            GROUP_NAME="dockerhost"
        fi
        usermod -aG "$GROUP_NAME" appuser || true
    fi
fi

if [ "$(id -u)" = "0" ]; then
    RUN="setpriv --reuid=appuser --regid=appuser --init-groups"
else
    RUN=""
fi

echo "[securelab] Инициализация базы данных и администратора..."
$RUN flask --app wsgi:app init-db

echo "[securelab] Запуск gunicorn..."
exec $RUN gunicorn \
    --bind 0.0.0.0:5000 \
    --workers "${GUNICORN_WORKERS:-2}" \
    --worker-class "${GUNICORN_WORKER_CLASS:-gthread}" \
    --threads "${GUNICORN_THREADS:-64}" \
    --access-logfile - \
    --error-logfile - \
    wsgi:app
