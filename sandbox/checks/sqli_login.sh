#!/bin/bash
# Проверка задания <SQL-инъекция: обход входа>.
# Запускается внутри песочницы от имени root через docker exec.

set -u

ANSWER_FILE="${ANSWER_FILE:-/home/student/sqli.txt}"
EXPECTED_FLAG="SL{sqli_login_7b21}"

if [ ! -s "$ANSWER_FILE" ]; then
    echo "FAIL: файл $ANSWER_FILE не найден или пуст."
    echo "Получите флаг через уязвимую форму входа и запишите его в файл."
    exit 1
fi

found="$(tr -d '\r' < "$ANSWER_FILE" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' | grep -m 1 -v '^$')"

if [ "$found" = "$EXPECTED_FLAG" ]; then
    echo "SUCCESS: флаг SQL-инъекции записан верно."
    exit 0
fi

echo "FAIL: в файле неверный флаг."
echo "Проверьте ответ формы входа и запишите только строку SL{...}."
exit 1
