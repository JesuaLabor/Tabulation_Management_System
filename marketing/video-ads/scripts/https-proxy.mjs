// Serves the local demo web app over HTTPS, the way a real deployment behind nginx runs, so the
// captured judge screens show the app's HTTPS state. Uses a throwaway self-signed certificate:
//
//   openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj "/CN=127.0.0.1" \
//     -addext "subjectAltName=IP:127.0.0.1" -keyout key.pem -out cert.pem
//   node scripts/https-proxy.mjs 3443 3005 <dir with key.pem and cert.pem>

import https from 'node:https';
import http from 'node:http';
import net from 'node:net';
import { readFileSync } from 'node:fs';

const [listenPort, targetPort, certDir] = process.argv.slice(2);
const target = { host: '127.0.0.1', port: Number(targetPort) };

const server = https.createServer(
  { key: readFileSync(`${certDir}/key.pem`), cert: readFileSync(`${certDir}/cert.pem`) },
  (req, res) => {
    const upstream = http.request(
      { ...target, method: req.method, path: req.url, headers: { ...req.headers, host: `${target.host}:${target.port}` } },
      (up) => {
        res.writeHead(up.statusCode, up.headers);
        up.pipe(res);
      },
    );
    upstream.on('error', (err) => {
      res.writeHead(502);
      res.end(String(err));
    });
    req.pipe(upstream);
  },
);

// The dev server's live-reload websocket.
server.on('upgrade', (req, socket, head) => {
  const upstream = net.connect(target.port, target.host, () => {
    const headers = Object.entries({ ...req.headers, host: `${target.host}:${target.port}` })
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');
    upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`);
    upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

server.listen(Number(listenPort), '127.0.0.1', () => console.log(`https://127.0.0.1:${listenPort} -> http://127.0.0.1:${targetPort}`));
