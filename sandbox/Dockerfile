FROM alpine:3.20

RUN apk add --no-cache \
        bash \
        curl \
        iproute2 \
        nmap \
        netcat-openbsd \
        python3 \
    && adduser -D -u 1000 -s /bin/bash student \
    && mkdir -p /opt/securelab /home/student \
    && chown -R student:student /home/student

# target.py намеренно отсутствует: он лежит только в образе узла-цели
# (sandbox/Dockerfile.target), чтобы студент не прочитал ответы из песочницы.
COPY checks /opt/securelab/checks
COPY wordlists /opt/securelab/wordlists
COPY check.sh /opt/securelab/check.sh
COPY bashrc /opt/securelab/bashrc

# Нормализация переводов строк: CRLF в скриптах и .bashrc ломает bash
# внутри контейнера ("bash: $'\r': command not found").
# Проверочные скрипты содержат ожидаемые ответы, поэтому доступны только root
# (700); backend запускает их через docker exec от имени root.
RUN sed -i 's/\r$//' /opt/securelab/check.sh /opt/securelab/checks/*.sh \
        /opt/securelab/wordlists/*.txt /opt/securelab/bashrc \
    && chown -R root:root /opt/securelab/checks /opt/securelab/wordlists \
        /opt/securelab/check.sh \
    && chmod 700 /opt/securelab/checks /opt/securelab/check.sh /opt/securelab/checks/*.sh \
    && chmod 755 /opt/securelab/wordlists \
    && chmod 644 /opt/securelab/wordlists/*.txt /opt/securelab/bashrc \
    && chmod 755 /opt/securelab

USER student
WORKDIR /home/student

CMD ["sleep", "infinity"]
