export const userRoom = (userId: string) => `user:${userId}`;
export const serverRoom = (serverId: string) => `server:${serverId}`;
export const callRoom = (type: string, conversationId: string) =>
  `call:${type}:${conversationId}`;
