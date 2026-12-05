import React, { useEffect, useRef, useState } from "react";
import { DoomEngine, Hud, InputState } from "./doom/game";

const CSS = `
.doom-mod-shell, .doom-mod-shell * { box-sizing: border-box; }
.doom-mod-shell {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 480px;
  display: flex;
  flex-direction: column;
  background: #121418;
  color: #f2ead8;
  font-family: "Segoe UI", sans-serif;
  user-select: none;
  overflow: hidden;
}
.doom-mod-bar, .doom-mod-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  background: #1b2028;
  flex-wrap: wrap;
}
.doom-mod-title { font-weight: 700; letter-spacing: 0.08em; color: #e24b3a; }
.doom-mod-muted { color: #b7ad9c; font-size: 13px; }
.doom-mod-stat { min-width: 72px; font-variant-numeric: tabular-nums; }
.doom-mod-stage { position: relative; flex: 1; min-height: 0; }
.doom-mod-stage canvas {
  width: 100%;
  height: 100%;
  display: block;
  background: #090a0c;
  image-rendering: pixelated;
  touch-action: none;
}
.doom-mod-card {
  position: absolute;
  left: 50%;
  top: 46%;
  transform: translate(-50%, -50%);
  width: min(460px, calc(100% - 28px));
  background: rgba(10, 12, 16, 0.88);
  border: 1px solid #5a4030;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.doom-mod-card h1 { margin: 0; font-size: 28px; letter-spacing: 0.12em; color: #e24b3a; }
.doom-mod-card p { margin: 0; line-height: 1.4; color: #ddd4c4; }
.doom-mod-row { display: flex; gap: 8px; flex-wrap: wrap; }
.doom-mod-btn, .doom-mod-select {
  background: #2a303a;
  color: #f2ead8;
  border: 1px solid #6a5438;
  min-height: 44px;
  padding: 8px 12px;
  font: inherit;
  cursor: pointer;
}
.doom-mod-btn.primary { background: #8d2a22; border-color: #e24b3a; }
.doom-mod-btn:active { transform: translateY(1px); }
.doom-mod-btn input { display: none; }
.doom-mod-select { max-width: 100%; }
.doom-mod-toast {
  position: absolute;
  left: 12px;
  bottom: 12px;
  background: rgba(0,0,0,0.7);
  padding: 6px 10px;
  letter-spacing: 0.06em;
}
.doom-mod-error { color: #ffb4a8; }
.doom-mod-pad {
  width: 128px;
  height: 128px;
  border-radius: 64px;
  border: 1px solid #6a5438;
  background: radial-gradient(circle at 50% 50%, #343b48, #1b2028 70%);
  position: relative;
  touch-action: none;
}
.doom-mod-knob {
  width: 48px;
  height: 48px;
  border-radius: 24px;
  background: #e0a15a;
  position: absolute;
  left: 40px;
  top: 40px;
}
.doom-mod-controls { justify-content: space-between; }
.doom-mod-actions { display: flex; gap: 8px; flex-wrap: wrap; }
`;

function blankInput(): InputState {
  return { forward: 0, strafe: 0, turn: 0, run: false, fire: false, use: false };
}

function sameHud(a: Hud, b: Hud): boolean {
  return (
    a.mode === b.mode &&
    a.health === b.health &&
    a.armor === b.armor &&
    a.ammo === b.ammo &&
    a.weapon === b.weapon &&
    a.message === b.message &&
    a.mapName === b.mapName &&
    a.kills === b.kills &&
    a.automap === b.automap &&
    a.wadLabel === b.wadLabel &&
    a.maps.join() === b.maps.join()
  );
}

export function DoomView(): JSX.Element {
  const engineRef = useRef<DoomEngine | null>(null);
  if (!engineRef.current) engineRef.current = new DoomEngine();
  const engine = engineRef.current;
  const [hud, setHud] = useState<Hud>(() => engine.snapshot());
  const hudRef = useRef(hud);
  hudRef.current = hud;
  const [error, setError] = useState("");
  const [mapChoice, setMapChoice] = useState("HANGAR");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const keys = useRef(new Set<string>());
  const stick = useRef({ x: 0, y: 0 });
  const runHeld = useRef(false);
  const shellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const input = readInput(keys.current, stick.current, runHeld.current);
      engine.frame(dt, input);
      paint(canvas, engine);
      const snap = engine.snapshot();
      if (!sameHud(snap, hudRef.current)) setHud(snap);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [engine]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (isGameKey(event.code)) event.preventDefault();
      if (event.repeat) {
        keys.current.add(event.code);
        return;
      }
      keys.current.add(event.code);
      if (event.code === "Tab") engine.toggleMap();
      if (event.code === "Digit1") engine.setWeapon("pistol");
      if (event.code === "Digit2") engine.setWeapon("shotgun");
      if (event.code === "KeyR" && engine.mode !== "title") engine.restart();
      if (event.code === "Enter" && engine.mode === "title") engine.playBuiltin();
    };
    const up = (event: KeyboardEvent) => keys.current.delete(event.code);
    const blur = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [engine]);

  async function onWad(file: File | undefined): Promise<void> {
    if (!file) return;
    setError("");
    try {
      engine.loadWad(await file.arrayBuffer());
      const snap = engine.snapshot();
      setMapChoice(snap.maps[0] || "HANGAR");
      setHud(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that WAD.");
    }
  }

  function playChosen(): void {
    setError("");
    try {
      if (mapChoice === "HANGAR") engine.playBuiltin();
      else engine.playMap(mapChoice);
      setHud(engine.snapshot());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start that map.");
    }
  }

  const showCard = hud.mode !== "play";
  return (
    <div className="doom-mod-shell" ref={shellRef} tabIndex={0}>
      <style>{CSS}</style>
      <div className="doom-mod-bar">
        <span className="doom-mod-title">MODULE OF DOOM</span>
        <span className="doom-mod-stat">HP {hud.health}</span>
        <span className="doom-mod-stat">ARM {hud.armor}</span>
        <span className="doom-mod-stat">AMMO {hud.ammo}</span>
        <span className="doom-mod-stat">{hud.weapon.toUpperCase()}</span>
        <span className="doom-mod-muted">
          {hud.mapName} · {hud.kills}/{hud.total} · {hud.wadLabel}
        </span>
      </div>
      <div className="doom-mod-stage">
        <canvas ref={canvasRef} aria-label="Doom view" />
        {hud.message ? <div className="doom-mod-toast">{hud.message}</div> : null}
        {showCard ? (
          <div className="doom-mod-card">
            {hud.mode === "title" ? (
              <>
                <h1>MODULE OF DOOM</h1>
                <p>
                  A Doom-format game for the Dr.DART main screen. It draws WAD maps and does not
                  move the robot.
                </p>
                <p className="doom-mod-muted">
                  WASD move, arrows turn, Shift run, Space fire, E use, Tab map. Pendant pads are
                  under the view.
                </p>
                <div className="doom-mod-row">
                  <button className="doom-mod-btn primary" onClick={() => engine.playBuiltin()}>
                    Play hangar
                  </button>
                  <label className="doom-mod-btn">
                    Load WAD
                    <input
                      type="file"
                      accept=".wad,.WAD"
                      onChange={(event) => void onWad(event.target.files?.[0])}
                    />
                  </label>
                </div>
                {hud.maps.length && hud.maps[0] !== "HANGAR" ? (
                  <div className="doom-mod-row">
                    <select
                      className="doom-mod-select"
                      value={mapChoice}
                      onChange={(event) => setMapChoice(event.target.value)}
                    >
                      {hud.maps.map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                    <button className="doom-mod-btn primary" onClick={playChosen}>
                      Play map
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}
            {hud.mode === "dead" ? (
              <>
                <h1>YOU DIED</h1>
                <p>
                  Kills {hud.kills}/{hud.total}. Time {hud.time.toFixed(1)}s.
                </p>
                <button className="doom-mod-btn primary" onClick={() => engine.restart()}>
                  Restart
                </button>
              </>
            ) : null}
            {hud.mode === "complete" ? (
              <>
                <h1>LEVEL COMPLETE</h1>
                <p>
                  Kills {hud.kills}/{hud.total}. Items {hud.items}. Time {hud.time.toFixed(1)}s.
                </p>
                <div className="doom-mod-row">
                  <button className="doom-mod-btn primary" onClick={() => engine.nextMap()}>
                    Continue
                  </button>
                  <button className="doom-mod-btn" onClick={() => engine.restart()}>
                    Replay
                  </button>
                </div>
              </>
            ) : null}
            {error ? <p className="doom-mod-error">{error}</p> : null}
          </div>
        ) : null}
      </div>
      <div className="doom-mod-controls">
        <Stick
          onChange={(x, y) => {
            stick.current = { x, y };
          }}
        />
        <div className="doom-mod-actions">
          <Hold label="LEFT" onHold={(down) => setKey(keys.current, "ArrowLeft", down)} />
          <Hold label="RIGHT" onHold={(down) => setKey(keys.current, "ArrowRight", down)} />
          <button className="doom-mod-btn primary" onPointerDown={() => engine.pressFire()}>
            FIRE
          </button>
          <button className="doom-mod-btn" onPointerDown={() => engine.pressUse()}>
            USE
          </button>
          <Hold label="RUN" onHold={(down) => (runHeld.current = down)} />
          <button className="doom-mod-btn" onClick={() => engine.toggleMap()}>
            MAP
          </button>
        </div>
      </div>
    </div>
  );
}

function setKey(keys: Set<string>, code: string, down: boolean): void {
  if (down) keys.add(code);
  else keys.delete(code);
}

function isGameKey(code: string): boolean {
  return (
    code === "Space" ||
    code === "Tab" ||
    code === "ArrowUp" ||
    code === "ArrowDown" ||
    code === "ArrowLeft" ||
    code === "ArrowRight"
  );
}

function readInput(keys: Set<string>, stick: { x: number; y: number }, runHeld: boolean): InputState {
  let forward = 0;
  let strafe = 0;
  let turn = 0;
  if (keys.has("KeyW") || keys.has("ArrowUp")) forward += 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) forward -= 1;
  if (keys.has("KeyA")) strafe -= 1;
  if (keys.has("KeyD")) strafe += 1;
  if (keys.has("ArrowLeft") || keys.has("KeyQ")) turn -= 1;
  if (keys.has("ArrowRight")) turn += 1;
  forward = clamp1(forward + stick.y);
  strafe = clamp1(strafe + stick.x);
  return {
    forward,
    strafe,
    turn: clamp1(turn),
    run: runHeld || keys.has("ShiftLeft") || keys.has("ShiftRight"),
    fire: keys.has("Space") || keys.has("ControlLeft"),
    use: keys.has("KeyE") || keys.has("KeyF"),
  };
}

function clamp1(value: number): number {
  return value < -1 ? -1 : value > 1 ? 1 : value;
}

function paint(canvas: HTMLCanvasElement, engine: DoomEngine): void {
  const cssW = canvas.clientWidth || 320;
  const cssH = canvas.clientHeight || 180;
  const scale = cssW > 900 ? 2 : 3;
  const width = Math.max(160, Math.min(480, Math.floor(cssW / scale)));
  const height = Math.max(100, Math.min(270, Math.floor(cssH / scale)));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  const image = ctx.createImageData(width, height);
  engine.paint(image.data, width, height);
  ctx.putImageData(image, 0, 0);
}

function Stick(props: { onChange: (x: number, y: number) => void }): JSX.Element {
  const pad = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 40, y: 40 });
  function point(event: React.PointerEvent): void {
    const rect = pad.current?.getBoundingClientRect();
    if (!rect) return;
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const limit = rect.width * 0.32;
    const mag = Math.hypot(dx, dy) || 1;
    const scale = Math.min(1, mag / limit);
    props.onChange((dx / mag) * scale, (-dy / mag) * scale);
    setKnob({ x: 40 + (dx / mag) * scale * 28, y: 40 + (dy / mag) * scale * 28 });
  }
  function release(): void {
    props.onChange(0, 0);
    setKnob({ x: 40, y: 40 });
  }
  return (
    <div
      className="doom-mod-pad"
      ref={pad}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        point(event);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div className="doom-mod-knob" style={{ left: knob.x, top: knob.y }} />
    </div>
  );
}

function Hold(props: { label: string; onHold: (down: boolean) => void }): JSX.Element {
  return (
    <button
      className="doom-mod-btn"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        props.onHold(true);
      }}
      onPointerUp={() => props.onHold(false)}
      onPointerCancel={() => props.onHold(false)}
    >
      {props.label}
    </button>
  );
}
