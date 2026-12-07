#!/bin/bash
# Проверка задания «Анализ HTTP-заголовков».

set -u

ANSWER_FILE="${ANSWER_FILE:-/home/student/http_headers.txt}"
EXPECTED="SL-HEADER-7f3a9c"

if [ ! -s "$ANSWER_FILE" ]; then
    echo "FAIL: файл $ANSWER_FILE не найден или пуст."
    echo "Получите заголовки: curl -I http://target:8080"
    exit 1
fi

if grep -qF "$EXPECTED" "$ANSWER_FILE"; then
    echo "SUCCESS: значение заголовка X-SecureLab-Lesson найдено: $EXPECTED"
    exit 0
fi

echo "FAIL: в файле нет корректного значения заголовка X-SecureLab-Lesson."
echo "Подсказка: curl -I http://target:8080"
echo "Запишите только значение заголовка, например:"
echo "  echo \"ЗНАЧЕНИЕ\" > $ANSWER_FILE"
exit 1
