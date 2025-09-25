<template>
    <div class="game-root">
        <canvas ref="canvas" width="800" height="600"></canvas>
        <div class="hud">
            <input v-model="name" placeholder="name" @blur="setName" />
            <div>Ping: {{ ping }} ms</div>
            <div>Your HP: {{ you?.hp ?? '-' }}</div>
        </div>
    </div>
</template>

<script lang="ts">
import { defineComponent, onMounted, ref, reactive, onBeforeUnmount } from "vue";
import { Net, PlayerDTO, BulletDTO, Vec2 } from "../services/net";

export default defineComponent({
    setup() {
        const canvas = ref<HTMLCanvasElement | null>(null);
        const net = new Net();
        const you = ref<PlayerDTO | null>(null);
        const players = reactive(new Map<string, PlayerDTO>());
        const bullets = reactive(new Map<string, BulletDTO>());
        const inputState = reactive({ up: false, down: false, left: false, right: false, mouse: { x: 0, y: 0 }, firing: false });
        const seq = ref(0);
        const name = ref("");
        const ping = ref(0);

        net.onMessage = (m) => {
            if (m.type === "welcome") {
                you.value = m.you;
                players.set(m.id, m.you);
            } else if (m.type === "state" || m.type === "snapshot") {
                // replace snapshot
                players.clear();
                for (const p of m.players) players.set(p.id, p);
                bullets.clear();
                for (const b of m.bullets) bullets.set(b.id, b);
            } else if (m.type === "spawnBullet") {
                bullets.set(m.bullet.id, m.bullet);
            } else if (m.type === "removePlayer") {
                players.delete(m.id);
            }
        };

        function setName() {
            if (name.value.trim()) net.setName(name.value.trim());
        }

        onMounted(() => {
            net.connect();

            const ctx = canvas.value!.getContext("2d")!;
            let last = performance.now();

            // input handlers
            window.addEventListener("keydown", (e) => {
                if (e.key === "w") inputState.up = true;
                if (e.key === "s") inputState.down = true;
                if (e.key === "a") inputState.left = true;
                if (e.key === "d") inputState.right = true;
            });
            window.addEventListener("keyup", (e) => {
                if (e.key === "w") inputState.up = false;
                if (e.key === "s") inputState.down = false;
                if (e.key === "a") inputState.left = false;
                if (e.key === "d") inputState.right = false;
            });
            canvas.value!.addEventListener("mousemove", (ev) => {
                const rect = canvas.value!.getBoundingClientRect();
                inputState.mouse.x = ev.clientX - rect.left;
                inputState.mouse.y = ev.clientY - rect.top;
            });
            canvas.value!.addEventListener("mousedown", (ev) => {
                inputState.firing = true;
                // immediate shoot
                shoot();
            });
            canvas.value!.addEventListener("mouseup", () => {
                inputState.firing = false;
            });

            function shoot() {
                if (!you.value) return;
                const dir = { x: inputState.mouse.x - you.value.pos.x, y: inputState.mouse.y - you.value.pos.y };
                const l = Math.hypot(dir.x, dir.y) || 1;
                net.sendShoot({ x: dir.x / l, y: dir.y / l });
            }

            function step(now: number) {
                const dt = Math.min((now - last) / 1000, 0.05);
                last = now;

                // local movement prediction
                if (you.value) {
                    const move = { x: (inputState.right ? 1 : 0) - (inputState.left ? 1 : 0), y: (inputState.down ? 1 : 0) - (inputState.up ? 1 : 0) };
                    const len = Math.hypot(move.x, move.y) || 1;
                    const speed = 200;
                    you.value.pos.x += (move.x / len) * speed * dt;
                    you.value.pos.y += (move.y / len) * speed * dt;

                    // send input to server with seq
                    seq.value++;
                    net.sendInput(move, seq.value, dt);

                    // optionally auto-fire when mouse held
                    if (inputState.firing) {
                        // throttle fire locally: fire every 0.2s
                        // for brevity, we call shoot directly a bit, could implement timer
                        shoot();
                    }
                }

                // simple interpolation for other players & bullets (client-side linear)
                // For simplicity we accept server snapshots to override regularly.

                // render
                ctx.clearRect(0, 0, canvas.value!.width, canvas.value!.height);
                // background
                ctx.fillStyle = "#111";
                ctx.fillRect(0, 0, canvas.value!.width, canvas.value!.height);

                // draw bullets
                for (const b of bullets.values()) {
                    ctx.beginPath();
                    ctx.arc(b.pos.x, b.pos.y, 4, 0, Math.PI * 2);
                    ctx.fillStyle = "yellow";
                    ctx.fill();
                }

                // draw players
                for (const p of players.values()) {
                    ctx.save();
                    ctx.translate(p.pos.x, p.pos.y);
                    // body
                    ctx.fillStyle = p.id === you.value?.id ? "#4af" : "#f44";
                    ctx.beginPath();
                    ctx.arc(0, 0, 12, 0, Math.PI * 2);
                    ctx.fill();
                    // hp
                    ctx.fillStyle = "white";
                    ctx.font = "10px sans-serif";
                    ctx.textAlign = "center";
                    ctx.fillText(`${p.name ?? p.id.slice(0, 4)} (${p.hp})`, 0, -18);
                    ctx.restore();
                }

                // HUD crosshair
                ctx.beginPath();
                ctx.arc(inputState.mouse.x, inputState.mouse.y, 6, 0, Math.PI * 2);
                ctx.strokeStyle = "white";
                ctx.stroke();

                requestAnimationFrame(step);
            }
            requestAnimationFrame(step);

            // ping measurement
            let lastPingTs = 0;
            setInterval(() => {
                if (net.ws && net.ws.readyState === WebSocket.OPEN) {
                    lastPingTs = performance.now();
                    net.send({ type: "ping" });
                }
            }, 2000);
            // if server echos ping, you'd set ping measurement in onMessage. For brevity the server doesn't - ping remains 0.

        });

        onBeforeUnmount(() => {
            // cleanup
        });

        return { canvas, you, players, bullets, name, setName, ping };
    },
});
</script>

<style scoped>
.game-root {
    position: relative;
    display: inline-block;
}

canvas {
    border: 1px solid #333;
    background: #111;
    display: block;
}

.hud {
    position: absolute;
    left: 8px;
    top: 8px;
    color: white;
    font-family: sans-serif;
}

input {
    padding: 4px;
    font-size: 14px;
    margin-bottom: 6px;
}
</style>
