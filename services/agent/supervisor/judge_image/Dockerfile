# Image penilai Fase 9 (9.1). Biner Claude Code dipasang apa adanya dari paket resmi, versi DIKUNCI, tidak dimodifikasi.
# Dibangun sekali dengan jaringan (python -m supervisor.judge_runner build); dijalankan tanpa jaringan kecuali proxy allowlist.
FROM node:22-slim
ARG CLAUDE_CODE_VERSION=2.1.261
RUN npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} && npm cache clean --force
USER node
WORKDIR /home/node
ENTRYPOINT ["claude"]
