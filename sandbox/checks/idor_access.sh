#!/bin/bash
# Проверка задания <IDOR: чужой профиль по ID>.
# Запускается внутри песочницы от имени root через docker exec.

set -u

ANSWER_FILE="${ANSWER_FILE:-/home/student/idor.txt}"
EXPECTED_FLAG="SL{idor_access_2f9a}"

if [ ! -s "$ANSWER_FILE" ]; then
    echo "FAIL: файл $ANSWER_FILE не найден или пуст."
    echo "Запросите чужой профиль по id и запишите флаг в файл."
    exit 1
fi

found="$(tr -d '\r' < "$ANSWER_FILE" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' | grep -m 1 -v '^$')"

if [ "$found" = "$EXPECTED_FLAG" ]; then
    echo "SUCCESS: флаг IDOR записан верно."
    exit 0
fi

echo "FAIL: в файле неверный флаг."
echo "Проверьте ответ маршрута профиля и запишите только строку SL{...}."
exit 1
