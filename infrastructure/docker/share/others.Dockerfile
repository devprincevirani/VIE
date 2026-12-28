# The programs of others that VIE needs, for the shared file (scripts/share.mjs).
# They get a name of our own, so loading them never changes the images of another project.
ARG POSTGRES REDIS LOCAL_AI

FROM ${POSTGRES} AS postgres

FROM ${REDIS} AS redis

FROM ${LOCAL_AI} AS local-ai
COPY --chmod=755 infrastructure/docker/setup/download-model.sh /download-model.sh
COPY infrastructure/docker/local-ai/models.ini /models.ini
