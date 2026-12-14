const socketsByUser = new Map<string, Set<string>>();

export function addPresence(userId: string, socketId: string): boolean {
  const existing = socketsByUser.get(userId);
  if (existing) {
    existing.add(socketId);
    return false;
  }
  socketsByUser.set(userId, new Set([socketId]));
  return true;
}

export function removePresence(userId: string, socketId: string): boolean {
  const existing = socketsByUser.get(userId);
  if (!existing) return false;
  existing.delete(socketId);
  if (existing.size === 0) {
    socketsByUser.delete(userId);
    return true;
  }
  return false;
}

export function isOnline(userId: string): boolean {
  return socketsByUser.has(userId);
}

export function onlineUserIds(): string[] {
  return [...socketsByUser.keys()];
}

export function onlineCount(): number {
  return socketsByUser.size;
}
