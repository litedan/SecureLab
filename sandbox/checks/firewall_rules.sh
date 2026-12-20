#!/bin/bash
set -u

RULES_FILE="${RULES_FILE:-/home/student/firewall_rules.txt}"

if [ ! -s "$RULES_FILE" ]; then
    echo "FAIL: файл $RULES_FILE не найден или пуст."
    echo "Запишите правила iptables по строке на правило."
    exit 1
fi

# убрать комментарии и лишние пробелы, но сохранить строки правил
normalize() {
    sed 's/#.*//' "$1" | sed '/^[[:space:]]*$/d' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//'
}

normalized="$(mktemp)"
normalize "$RULES_FILE" > "$normalized"

required=(
  "iptables -A INPUT -i lo -j ACCEPT"
  "iptables -A INPUT -m state --state ESTABLISHED,RELATED -j ACCEPT"
  "iptables -A INPUT -p tcp --dport 8080 -j ACCEPT"
  "iptables -A INPUT -p tcp --dport 2222 -j DROP"
  "iptables -A INPUT -p tcp --dport 3306 -j DROP"
  "iptables -P INPUT DROP"
)

missing=0
for rule in "${required[@]}"; do
    if ! grep -Fqx "$rule" "$normalized"; then
        echo "FAIL: отсутствует правило: $rule"
        missing=1
    fi
done

if grep -Eq -- '--dport (2222|3306).*ACCEPT' "$normalized"; then
    echo "FAIL: порты 2222 и 3306 должны быть закрыты."
    missing=1
fi

rm -f "$normalized"

if [ "$missing" -eq 0 ]; then
    echo "SUCCESS: базовые правила firewall составлены верно."
    exit 0
fi

exit 1
