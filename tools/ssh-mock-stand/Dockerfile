# Демо-стенд по SSH без видеокарты: показать подключение стенда, проверку (GPU, ОЗУ, диск)
# и кнопки, которые появляются только у SSH-стенда. nvidia-smi – заглушка, называет одну
# RTX 5090; ОЗУ подставная – 256 ГБ (compose монтирует meminfo), диск – хоста. Запустить vLLM тут не на чем: тест упадёт с понятной
# ошибкой. Только для локальной демонстрации, профиль compose «sim».
FROM ubuntu:24.04
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends openssh-server python3 \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /run/sshd /root/.ssh && chmod 700 /root/.ssh \
 && sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/; s/^#\?PermitRootLogin .*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
COPY nvidia-smi /usr/local/bin/nvidia-smi
COPY entrypoint.sh /entrypoint.sh
RUN chmod 755 /usr/local/bin/nvidia-smi /entrypoint.sh
EXPOSE 22
ENTRYPOINT ["/entrypoint.sh"]
