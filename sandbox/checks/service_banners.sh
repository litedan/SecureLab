#!/bin/bash
# Проверка задания «Баннеры сетевых сервисов».

set -u

ANSWER_FILE="${ANSWER_FILE:-/home/student/banners.txt}"
SSH_EXPECTED="OpenSSH_9.7p1"
MYSQL_EXPECTED="MySQL 8.0.36"

if [ ! -s "$ANSWER_FILE" ]; then
    echo "FAIL: файл $ANSWER_FILE не найден или пуст."
    echo "Подключитесь к сервисам: nc target 2222 и nc target 3306"
    exit 1
fi

missing=""
if ! grep -Eq 'OpenSSH[ _]9\.7p1' "$ANSWER_FILE"; then
    missing="${missing} SSH(${SSH_EXPECTED})"
fi
if ! grep -Eq 'MySQL[ _]8\.0\.36' "$ANSWER_FILE"; then
    missing="${missing} MySQL(${MYSQL_EXPECTED})"
fi

if [ -z "$missing" ]; then
    echo "SUCCESS: версии сервисов определены верно: $SSH_EXPECTED, $MYSQL_EXPECTED"
    exit 0
fi

echo "FAIL: не найдены корректные баннеры:$missing"
echo "Подсказка: nc target 2222 и nc target 3306 (или nmap -sV target)."
echo "Запишите обе строки с названием и версией в $ANSWER_FILE."
exit 1
