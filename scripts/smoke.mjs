import { io } from "socket.io-client";

const BASE = process.env.ORBIT_TEST_URL ?? "http://localhost:4000";
const PASSWORD = "OrbitTest123!";
const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

let passed = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  ok  ${name}`);
  } else {
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function request(path, { method = "GET", token, json, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }
  const response = await fetch(`${BASE}${path}`, { method, headers, body });
  const raw = await response.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = raw;
  }
  if (!response.ok) {
    throw new Error(
      `${method} ${path} → ${response.status}: ${data?.error ?? raw ?? "sin respuesta"}`,
    );
  }
  return data;
}

async function waitForHealth() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const health = await request("/api/health");
      if (health?.ok) return health;
    } catch {
      /* reintento */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`El servidor no responde en ${BASE}`);
}

function connectSocket(token, label) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, {
      auth: { token },
      transports: ["websocket"],
      reconnection: false,
      forceNew: true,
    });
    const timer = setTimeout(() => reject(new Error(`Timeout del socket ${label}`)), 10_000);
    socket.on("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on("connect_error", (error) => {
      clearTimeout(timer);
      reject(new Error(`Socket ${label}: ${error.message}`));
    });
  });
}

function waitFor(socket, event, predicate = () => true, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timeout esperando «${event}»`));
    }, timeout);
    function handler(payload) {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(payload);
    }
    socket.on(event, handler);
  });
}

function emitAck(socket, event, payload, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout del ack de «${event}»`)), timeout);
    socket.emit(event, payload, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

const sockets = [];

async function main() {
  console.log(`Smoke test de Orbit contra ${BASE}\n`);
  const health = await waitForHealth();
  check("GET /api/health responde", health.ok === true && health.name === "Orbit");

  const config = await request("/api/config");
  check(
    "GET /api/config expone límites y registro",
    config?.maxUploadMb > 0 && config?.registrationEnabled === true && config?.name === "Orbit",
  );

  const userA = {
    email: `nova.${suffix}@orbit.test`,
    username: `nova_${suffix}`.slice(0, 24),
    displayName: "Nova Pruebas",
    password: PASSWORD,
  };
  const userB = {
    email: `lumen.${suffix}@orbit.test`,
    username: `lumen_${suffix}`.slice(0, 24),
    displayName: "Lumen Pruebas",
    password: PASSWORD,
  };

  const registeredA = await request("/api/auth/register", { method: "POST", json: userA });
  const registeredB = await request("/api/auth/register", { method: "POST", json: userB });
  const tokenA = registeredA.token;
  const tokenB = registeredB.token;
  check("Registro de dos cuentas", Boolean(tokenA && tokenB && registeredA.user.id !== registeredB.user.id));

  const loginA = await request("/api/auth/login", {
    method: "POST",
    json: { identifier: userA.username, password: PASSWORD },
  });
  check("Login con nombre de usuario", loginA.token === tokenA || loginA.user.id === registeredA.user.id);

  const me = await request("/api/auth/me", { token: tokenA });
  check("GET /api/auth/me devuelve el perfil", me?.user?.id === registeredA.user.id);

  const bootstrapA = await request("/api/bootstrap", { token: tokenA });
  const bootstrapB = await request("/api/bootstrap", { token: tokenB });
  check("Bootstrap incluye la comunidad pública", bootstrapA.servers.some((server) => server.inviteCode === "ORBIT"));
  check("Cada cuenta tiene su espacio privado", bootstrapA.servers.some((server) => !server.isPublic));
  check("El arranque trae servidores ICE", Array.isArray(bootstrapA.config.iceServers));

  const communityA = bootstrapA.servers.find((server) => server.inviteCode === "ORBIT");
  const communityB = bootstrapB.servers.find((server) => server.inviteCode === "ORBIT");
  const general = communityA?.channels.find((channel) => channel.type === "text");
  const voiceChannel = communityA?.channels.find((channel) => channel.type === "voice");
  check("La comunidad tiene canal de texto y voz", Boolean(general && voiceChannel));

  const socketA = await connectSocket(tokenA, "A");
  const socketB = await connectSocket(tokenB, "B");
  sockets.push(socketA, socketB);
  const presence = await request("/api/bootstrap", { token: tokenA });
  check(
    "Presencia en línea de ambas conexiones",
    presence.online.includes(registeredA.user.id) && presence.online.includes(registeredB.user.id),
  );

  const marker = `hola-${suffix}`;
  const incomingB = waitFor(
    socketB,
    "message:new",
    (message) => message.conversationId === general.id && message.content.includes(marker),
  );
  const sent = await emitAck(socketA, "message:send", {
    type: "channel",
    conversationId: general.id,
    content: `Hola desde el smoke test ${marker}`,
  });
  check("message:send con acuse de recibo", sent.ok === true && Boolean(sent.message?.id));
  const receivedByB = await incomingB;
  check("El mensaje llega en tiempo real a la otra persona", receivedByB.id === sent.message.id);

  const typedB = waitFor(
    socketA,
    "typing:update",
    (payload) =>
      payload.conversationId === general.id &&
      payload.user?.id === registeredB.user.id &&
      payload.active === true,
  );
  socketB.emit("typing", { type: "channel", conversationId: general.id, active: true });
  check("Indicador de escritura en tiempo real", (await typedB).active === true);

  const editedB = waitFor(
    socketB,
    "message:updated",
    (message) => message.id === sent.message.id && message.content.includes("editado"),
  );
  const edited = await emitAck(socketA, "message:edit", {
    messageId: sent.message.id,
    content: `Mensaje editado ${marker}`,
  });
  check("Edición de mensajes", edited.ok === true && (await editedB).editedAt !== null);

  const reactedA = waitFor(
    socketA,
    "message:reactions",
    (payload) => payload.messageId === sent.message.id && payload.active === true,
  );
  const reaction = await emitAck(socketB, "reaction:toggle", {
    messageId: sent.message.id,
    emoji: "🚀",
  });
  const reactionEvent = await reactedA;
  check(
    "Reacciones en tiempo real",
    reaction.ok === true && reactionEvent.reactions.some((item) => item.emoji === "🚀"),
  );

  const read = await request(`/api/conversations/channel/${general.id}/read`, {
    method: "POST",
    token: tokenB,
    json: { seq: sent.message.seq },
  });
  check("Marcar conversación como leída", typeof read.unread === "number");

  const search = await request(
    `/api/conversations/channel/${general.id}/search?q=${encodeURIComponent(marker)}`,
    { token: tokenB },
  );
  check("Búsqueda de mensajes", search.messages.some((message) => message.id === sent.message.id));

  const deletedB = waitFor(
    socketB,
    "message:deleted",
    (payload) => payload.messageId === sent.message.id,
  );
  const deleted = await emitAck(socketA, "message:delete", { messageId: sent.message.id });
  check("Eliminación de mensajes", deleted.ok === true && (await deletedB).messageId === sent.message.id);

  const pngBytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
    "base64",
  );
  const form = new FormData();
  form.append("file", new Blob([pngBytes], { type: "image/png" }), "orbit-smoke.png");
  const uploaded = await request("/api/uploads", { method: "POST", token: tokenA, form });
  check(
    "Subida de imagen con validación de contenido",
    uploaded?.upload?.kind === "image" && uploaded.upload.mime === "image/png",
  );

  const dm = await request("/api/dms", {
    method: "POST",
    token: tokenA,
    json: { userId: registeredB.user.id },
  });
  check("Creación de mensaje directo", Boolean(dm?.dm?.id && dm.dm.otherUser.id === registeredB.user.id));

  const dmMessageB = waitFor(
    socketB,
    "message:new",
    (message) => message.conversationId === dm.dm.id,
  );
  const dmMessage = await request(`/api/conversations/dm/${dm.dm.id}/messages`, {
    method: "POST",
    token: tokenA,
    json: { content: "Mensaje directo con adjunto", uploadId: uploaded.upload.id },
  });
  const dmReceived = await dmMessageB;
  check(
    "Mensaje directo con archivo adjunto",
    dmReceived.id === dmMessage.message.id && dmReceived.attachment?.kind === "image",
  );

  const createdServer = await request("/api/servers", {
    method: "POST",
    token: tokenA,
    json: { name: `Laboratorio ${suffix.slice(-4)}` },
  });
  check(
    "Crear servidor con canales por defecto",
    createdServer?.server?.channels?.length >= 2 && createdServer.server.role === "owner",
  );

  const invite = await request(`/api/invites/${createdServer.server.inviteCode}`, { token: tokenB });
  check("Consultar invitación por código", invite?.invite?.server?.id === createdServer.server.id);

  const joined = await request("/api/servers/join", {
    method: "POST",
    token: tokenB,
    json: { code: createdServer.server.inviteCode },
  });
  check("Unirse a un servidor con el código", joined?.server?.id === createdServer.server.id);

  const channelCreated = await request(`/api/servers/${createdServer.server.id}/channels`, {
    method: "POST",
    token: tokenA,
    json: { name: "Ideas del equipo", type: "text", topic: "Pruebas" },
  });
  check("Crear canal dentro del servidor", channelCreated?.channel?.name === "ideas-del-equipo");

  const profileUpdate = await request("/api/users/me", {
    method: "PATCH",
    token: tokenA,
    json: { displayName: "Nova Actualizada", customStatus: "Probando Orbit", preferredStatus: "idle" },
  });
  check(
    "Actualizar perfil y estado",
    profileUpdate?.user?.displayName === "Nova Actualizada" &&
      profileUpdate.user.preferredStatus === "idle",
  );

  const callIncoming = waitFor(
    socketB,
    "call:incoming",
    (payload) => payload.type === "dm" && payload.conversationId === dm.dm.id,
  );
  const callA = await emitAck(socketA, "call:join", {
    type: "dm",
    conversationId: dm.dm.id,
    kind: "video",
    state: { micEnabled: true, cameraEnabled: true },
  });
  check("Iniciar llamada y avisar a la otra persona", callA.ok === true && Boolean(callA.callKey));
  const incoming = await callIncoming;
  check("Aviso de llamada entrante con datos del emisor", incoming.from.id === registeredA.user.id);

  const peerJoinedA = waitFor(
    socketA,
    "call:peer-joined",
    (payload) => payload.peer.userId === registeredB.user.id,
  );
  const callB = await emitAck(socketB, "call:join", {
    type: "dm",
    conversationId: dm.dm.id,
    kind: "video",
  });
  const peerJoined = await peerJoinedA;
  check(
    "La segunda persona se une y recibe a la primera",
    callB.ok === true && callB.participants.some((peer) => peer.userId === registeredA.user.id) &&
      peerJoined.peer.socketId === socketB.id,
  );

  const signalB = waitFor(
    socketB,
    "call:signal",
    (payload) => payload.from === socketA.id && payload.data?.type === "offer",
  );
  socketA.emit("call:signal", {
    targetSocketId: socketB.id,
    data: { type: "offer", sdp: "v=0 prueba" },
  });
  check("Señalización WebRTC entre pares", (await signalB).data.sdp === "v=0 prueba");

  const stateA = waitFor(
    socketA,
    "call:peer-state",
    (payload) => payload.socketId === socketB.id && payload.state.micEnabled === false,
  );
  socketB.emit("call:state", { state: { micEnabled: false } });
  check("Actualización de micrófono/cámara", (await stateA).state.micEnabled === false);

  const leftA = waitFor(
    socketA,
    "call:peer-left",
    (payload) => payload.socketId === socketB.id && payload.reason === "left",
  );
  socketB.emit("call:leave");
  check("Salida ordenada de la llamada", (await leftA).reason === "left");

  const endedB = waitFor(socketB, "call:ended", (payload) => payload.callKey === callA.callKey);
  socketA.emit("call:leave");
  check("Fin de llamada y limpieza de sesión", (await endedB).callKey === callA.callKey);

  const healthAfter = await request("/api/health");
  check("El servidor sigue sano tras las pruebas", healthAfter.ok === true);

  console.log(`\n${passed} comprobaciones correctas, ${failures.length} fallos.`);
  if (failures.length > 0) {
    console.error("Fallos:");
    for (const failure of failures) console.error(` - ${failure}`);
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(`\nSmoke test abortado: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const socket of sockets) socket.disconnect();
    setTimeout(() => process.exit(process.exitCode ?? 0), 250);
  });
