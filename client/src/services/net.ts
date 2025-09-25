// client/src/services/net.ts
export type Vec2 = { x: number; y: number };
export type PlayerDTO = { id: string; pos: Vec2; dir: Vec2; hp: number; name?: string };
export type BulletDTO = { id: string; pos: Vec2; vel: Vec2; ownerId: string; life: number };

type Msg =
    | { type: "welcome"; id: string; you: PlayerDTO }
    | { type: "state"; players: PlayerDTO[]; bullets: BulletDTO[] }
    | { type: "snapshot"; players: PlayerDTO[]; bullets: BulletDTO[] }
    | { type: "spawnBullet"; bullet: BulletDTO }
    | { type: "removePlayer"; id: string };

export class Net {
    ws?: WebSocket;
    onMessage?: (m: Msg) => void;
    connect(url = "ws://localhost:8080") {
        this.ws = new WebSocket(url);
        this.ws.onopen = () => console.log("connected");
        this.ws.onmessage = (ev) => {
            const data = JSON.parse(ev.data) as Msg;
            this.onMessage && this.onMessage(data);
        };
        this.ws.onclose = () => console.log("disconnected");
    }
    send(obj: any) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
    }
    sendInput(move: Vec2, seq: number, dt: number) {
        this.send({ type: "input", move, seq, dt });
    }
    sendShoot(dir: Vec2) {
        this.send({ type: "shoot", dir });
    }
    setName(name: string) {
        this.send({ type: "setName", name });
    }
}
