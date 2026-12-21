#!/bin/bash
# Проверка задания <Подбор пароля веб-формы>.
# Запускается внутри песочницы от имени root через docker exec.

set -u

ANSWER_FILE="${ANSWER_FILE:-/home/student/bruteforce.txt}"
EXPECTED_PASSWORD="student2026"

if [ ! -s "$ANSWER_FILE" ]; then
    echo "FAIL: файл $ANSWER_FILE не найден или пуст."
    echo "Переберите словарь и запишите найденный пароль в файл."
    exit 1
fi

found="$(tr -d '\r' < "$ANSWER_FILE" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' | grep -m 1 -v '^$')"

if [ "$found" = "$EXPECTED_PASSWORD" ]; then
    echo "SUCCESS: пароль найден верно."
    exit 0
fi

echo "FAIL: в файле неверный пароль."
echo "Найдите строку словаря, на которую форма отвечает 200, и запишите её."
exit 1
