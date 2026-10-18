/** Snapshot operasi UI; stream memakai slice attached/detached miliknya sendiri. */
export type SessionTicket = { epoch: number; destination: string };

export function matchesSession(ticket: SessionTicket, current: SessionTicket): boolean {
  return ticket.epoch === current.epoch && ticket.destination === current.destination;
}

export function sessionDestination(conversationId: string | null, incognito: boolean): string {
  return incognito ? "incognito" : conversationId === null ? "new" : `conversation:${conversationId}`;
}
