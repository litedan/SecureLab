#!/bin/bash
# Проверка задания <Подмена cookie роли>.
# Запускается внутри песочницы от имени root через docker exec.

set -u

ANSWER_FILE="${ANSWER_FILE:-/home/student/cookie.txt}"
EXPECTED_FLAG="SL{cookie_tampering_8c3e}"

if [ ! -s "$ANSWER_FILE" ]; then
    echo "FAIL: файл $ANSWER_FILE не найден или пуст."
    echo "Подмените cookie role и запишите флаг из ответа в файл."
    exit 1
fi

found="$(tr -d '\r' < "$ANSWER_FILE" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' | grep -m 1 -v '^$')"

if [ "$found" = "$EXPECTED_FLAG" ]; then
    echo "SUCCESS: флаг подмены cookie записан верно."
    exit 0
fi

echo "FAIL: в файле неверный флаг."
echo "Проверьте ответ админского раздела и запишите только строку SL{...}."
exit 1
