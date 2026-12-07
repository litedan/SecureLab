#!/bin/bash
# Проверка задания «Сканирование портов».
# Запускается внутри песочницы от имени пользователя student.
# Возвращает код 0 при успехе и 1 при ошибке; текст результата читает backend.

set -u

ANSWER_FILE="${ANSWER_FILE:-/home/student/answer.txt}"
EXPECTED_PORTS="${EXPECTED_PORTS:-2222 8080 3306}"

if [ ! -s "$ANSWER_FILE" ]; then
    echo "FAIL: файл $ANSWER_FILE не найден или пуст."
    echo "Просканируйте target и запишите номера открытых TCP-портов в answer.txt."
    exit 1
fi

normalize() {
    tr -cs '0-9' '\n' | grep -E '^[0-9]+$' | sort -n | uniq | tr '\n' ' ' | sed 's/ *$//'
}

found="$(normalize < "$ANSWER_FILE")"
expected="$(printf '%s\n' $EXPECTED_PORTS | sort -n | uniq | tr '\n' ' ' | sed 's/ *$//')"

if [ -z "$found" ]; then
    echo "FAIL: в файле не найдено ни одного номера порта."
    exit 1
fi

if [ "$found" = "$expected" ]; then
    echo "SUCCESS: открытые TCP-порты найдены верно: $found"
    exit 0
fi

echo "FAIL: в ответе указаны порты: $found"
echo "Нужно указать все открытые TCP-порты и только их."
echo "Подсказка: nmap -sT target"
exit 1
