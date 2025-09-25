// server/src/index.ts
import { WebSocketServer, WebSocket } from "ws";
import { v4 as uuidv4 } from "uuid";

type Vec2 = { x: number; y: number };
type Player = {
    id: string;
    pos: Vec2;
    dir: Vec2;
    lastInputSeq: number;
    hp: number;
    name?: string;
};
type Bullet = {
    id: string;
    pos: Vec2;
    vel: Vec2;
    ownerId: string;
    life: number; // seconds
};

const wss = new WebSocketServer({ port: 8080 });
console.log("WebSocket server listening on ws://localhost:8080");

const clients = new Map<string, WebSocket>();
const players = new Map<string, Player>();
const bullets = new Map<string, Bullet>();

// helper
function broadcast(obj: any) {
    const data = JSON.stringify(obj);
    for (const [, ws] of clients) {
        if (ws.readyState === WebSocket.OPEN) ws.send(data);
    }
}

wss.on("connection", (ws) => {
    const id = uuidv4();
    clients.set(id, ws);

    // init player
    const player: Player = {
        id,
        pos: { x: Math.random() * 800, y: Math.random() * 600 },
        dir: { x: 0, y: 0 },
        lastInputSeq: 0,
        hp: 100,
        name: `P${id.slice(0, 4)}`,
    };
    players.set(id, player);

    // send welcome + full state
    ws.send(JSON.stringify({ type: "welcome", id, you: player }));
    broadcast({ type: "state", players: Array.from(players.values()), bullets: Array.from(bullets.values()) });

    ws.on("message", (msg) => {
        try {
            const data = JSON.parse(msg.toString());
            handleMessage(id, data);
        } catch (e) {
            console.warn("bad message", e);
        }
    });

    ws.on("close", () => {
        clients.delete(id);
        players.delete(id);
        broadcast({ type: "removePlayer", id });
    });
});

function handleMessage(id: string, msg: any) {
    if (msg.type === "input") {
        // client sends input snapshot
        const p = players.get(id);
        if (!p) return;
        // apply input with sequence id for simple reconciliation
        p.lastInputSeq = msg.seq ?? p.lastInputSeq;
        // simple movement: apply immediately on server authoritative
        const speed = 200; // px/s
        p.pos.x += (msg.move.x || 0) * (msg.dt || 0) * speed;
        p.pos.y += (msg.move.y || 0) * (msg.dt || 0) * speed;
    } else if (msg.type === "shoot") {
        const p = players.get(id);
        if (!p) return;
        const bId = uuidv4();
        const speed = 400;
        const vel = normalize(msg.dir);
        const bullet: Bullet = {
            id: bId,
            pos: { x: p.pos.x + vel.x * 20, y: p.pos.y + vel.y * 20 },
            vel: { x: vel.x * speed, y: vel.y * speed },
            ownerId: id,
            life: 3.0,
        };
        bullets.set(bId, bullet);
        // broadcast immediate spawn
        broadcast({ type: "spawnBullet", bullet });
    } else if (msg.type === "setName") {
        const p = players.get(id);
        if (p) p.name = msg.name;
    }
}

// game loop (server authoritative ticks bullets & simple collisions)
const TICK = 1 / 30; // 30Hz
setInterval(() => {
    // update bullets
    const remove: string[] = [];
    for (const [id, b] of bullets) {
        b.pos.x += b.vel.x * TICK;
        b.pos.y += b.vel.y * TICK;
        b.life -= TICK;
        if (b.life <= 0) remove.push(id);

        // check collision with players (very simple radius check)
        for (const [pid, p] of players) {
            if (pid === b.ownerId) continue;
            const dx = p.pos.x - b.pos.x, dy = p.pos.y - b.pos.y;
            const dist2 = dx * dx + dy * dy;
            if (dist2 < (15 * 15)) {
                // hit
                p.hp -= 25;
                remove.push(id);
                if (p.hp <= 0) {
                    // respawn
                    p.hp = 100;
                    p.pos = { x: Math.random() * 800, y: Math.random() * 600 };
                }
            }
        }
    }
    for (const id of new Set(remove)) bullets.delete(id);

    // broadcast snapshot
    broadcast({ type: "snapshot", players: Array.from(players.values()), bullets: Array.from(bullets.values()) });
}, TICK * 1000);

// simple normalize
function normalize(v: { x: number; y: number }) {
    const l = Math.hypot(v.x, v.y) || 1;
    return { x: v.x / l, y: v.y / l };
}
