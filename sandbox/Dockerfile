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

COPY target.py /opt/securelab/target.py
COPY checks /opt/securelab/checks
COPY check.sh /opt/securelab/check.sh
COPY bashrc /opt/securelab/bashrc

RUN chmod 755 /opt/securelab/check.sh /opt/securelab/checks/*.sh \
    && chmod 644 /opt/securelab/target.py /opt/securelab/bashrc

USER student
WORKDIR /home/student

CMD ["sleep", "infinity"]
