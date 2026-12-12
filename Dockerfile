FROM caddy:2-alpine

COPY Caddyfile /etc/caddy/Caddyfile
COPY *.html *.webmanifest sw.js /usr/share/caddy/
COPY assets/ /usr/share/caddy/assets/

ENV PORT=8080
EXPOSE 8080

CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
