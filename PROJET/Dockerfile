# Seenema - static frontend (React via CDN/Babel, no build step)
FROM nginx:1.27-alpine

# python3 is used by the entrypoint script to safely JSON-encode env values
RUN apk add --no-cache python3

# Nginx config
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf

# Runtime config generator (runs on container start via nginx entrypoint)
COPY docker/nginx/docker-entrypoint.d/10-generate-config.sh /docker-entrypoint.d/10-generate-config.sh
RUN chmod +x /docker-entrypoint.d/10-generate-config.sh

# App files
COPY index.html /usr/share/nginx/html/index.html
COPY PROJET.HTML /usr/share/nginx/html/PROJET.HTML
COPY PROJET.JS /usr/share/nginx/html/PROJET.JS
COPY style.css /usr/share/nginx/html/style.css
COPY logo.png /usr/share/nginx/html/logo.png
COPY pop.jpeg /usr/share/nginx/html/pop.jpeg

# Basic healthcheck
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

EXPOSE 80
