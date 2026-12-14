import { customAlphabet } from "nanoid";

const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
const generate = customAlphabet(alphabet, 18);

export function makeId(prefix: string): string {
  return `${prefix}_${generate()}`;
}

const inviteAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const generateInvite = customAlphabet(inviteAlphabet, 8);

export function makeInviteCode(): string {
  return generateInvite();
}
