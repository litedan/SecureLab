#!/bin/bash
# Проверка задания <Command Injection в диагностике>.
# Запускается внутри песочницы от имени root через docker exec.

set -u

ANSWER_FILE="${ANSWER_FILE:-/home/student/cmdinj.txt}"
EXPECTED_FLAG="SL{command_injection_4d0c}"

if [ ! -s "$ANSWER_FILE" ]; then
    echo "FAIL: файл $ANSWER_FILE не найден или пуст."
    echo "Выполните команду через параметр host и запишите флаг в файл."
    exit 1
fi

found="$(tr -d '\r' < "$ANSWER_FILE" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//' | grep -m 1 -v '^$')"

if [ "$found" = "$EXPECTED_FLAG" ]; then
    echo "SUCCESS: флаг command injection записан верно."
    exit 0
fi

echo "FAIL: в файле неверный флаг."
echo "Проверьте вывод диагностического маршрута и запишите только строку SL{...}."
exit 1
