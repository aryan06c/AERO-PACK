import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { assertRideMembership, verifyAuthToken, type AuthUser } from '../middleware/auth.js';

interface ClientSession {
  ws: WebSocket;
  user: AuthUser;
  topics: Set<string>;
}

const clients = new Set<ClientSession>();

const TOPIC_PATTERN = /^rides\/([a-zA-Z0-9-]+)\/(locations|alerts|sos|peloton|checkpoints)$/;

export function initRealtimeHub(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    if (req.url?.split('?', 1)[0] !== '/ws') return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const token = url.searchParams.get('token');
    if (!token) {
      ws.close(4001, 'Missing auth token');
      return;
    }

    let user: AuthUser;
    try {
      user = verifyAuthToken(token);
    } catch {
      ws.close(4002, 'Invalid auth token');
      return;
    }

    const session: ClientSession = { ws, user, topics: new Set() };
    clients.add(session);

    ws.send(JSON.stringify({ type: 'CONNECTED', userId: user.id, role: user.role, serverTime: new Date().toISOString() }));

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; topic?: string; topics?: string[] };
        if (msg.type === 'SUBSCRIBE') {
          const requested = msg.topics ?? (msg.topic ? [msg.topic] : []);
          const granted: string[] = [];
          const denied: string[] = [];

          for (const topic of requested) {
            const match = topic.match(TOPIC_PATTERN);
            if (!match) {
              denied.push(topic);
              continue;
            }
            const rideId = match[1];
            const membership = await assertRideMembership(rideId, user.id);
            if (membership.isMember || user.role === 'ADMIN') {
              session.topics.add(topic);
              granted.push(topic);
            } else {
              denied.push(topic);
            }
          }
          ws.send(JSON.stringify({ type: 'SUBSCRIBED', granted, denied }));
        } else if (msg.type === 'UNSUBSCRIBE' && msg.topic) {
          session.topics.delete(msg.topic);
        } else if (msg.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG', serverTime: new Date().toISOString() }));
        }
      } catch {
        ws.send(JSON.stringify({ type: 'ERROR', error: 'Malformed WS message' }));
      }
    });

    ws.on('close', () => {
      clients.delete(session);
    });
  });

  return wss;
}

export function publishToRideTopic(
  rideId: string,
  channel: 'locations' | 'alerts' | 'sos' | 'peloton' | 'checkpoints',
  eventType: string,
  payload: unknown
): void {
  const topic = `rides/${rideId}/${channel}`;
  const frame = JSON.stringify({
    type: 'EVENT',
    topic,
    eventType,
    payload,
    timestamp: new Date().toISOString(),
  });

  for (const client of clients) {
    if (client.ws.readyState === WebSocket.OPEN && client.topics.has(topic)) {
      client.ws.send(frame);
    }
  }
}

export function getRealtimeStats(): { connectedClients: number; activeSubscriptions: number } {
  let subs = 0;
  for (const c of clients) subs += c.topics.size;
  return { connectedClients: clients.size, activeSubscriptions: subs };
}
