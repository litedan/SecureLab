#!/bin/bash
# Проверка задания «Скрытый путь в robots.txt».

set -u

ANSWER_FILE="${ANSWER_FILE:-/home/student/hidden_path.txt}"
EXPECTED="SL{content_discovery_9c1e}"

if [ ! -s "$ANSWER_FILE" ]; then
    echo "FAIL: файл $ANSWER_FILE не найден или пуст."
    echo "Изучите robots.txt: curl http://target:8080/robots.txt"
    exit 1
fi

if grep -qF "$EXPECTED" "$ANSWER_FILE"; then
    echo "SUCCESS: найден и записан учебный флаг: $EXPECTED"
    exit 0
fi

echo "FAIL: в файле нет корректного флага."
echo "Подсказка: curl http://target:8080/robots.txt"
echo "Затем запросите скрытый путь и запишите строку вида SL{...} в $ANSWER_FILE."
exit 1
