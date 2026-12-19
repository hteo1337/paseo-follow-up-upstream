// The client's one question store (Your questions, More context), apart from the UI that reads it so both
// client/more-context.tsx and client/fleet.ts can reach it without a cycle (no-import-cycles, invariant 357).
//
// row-actions-go-to-the-rows-host: index.client.tsx hands over the mounted copy's own extras at load. While a fleet is
// drawn (Home or the sidebar view over two hosts or more), the store is the fleet's extras instead: its questions are
// every host's, and Read, Reply, Make a task, Ask again and a More context ask go to the copy that owns the question
// (client/fleet.ts, ownerOfQuestion). With no fleet on screen it is the mounted copy's, as before.
import type { RpcInput } from "@getpaseo/plugin";
import type { ContextRequest } from "../shared/catch-up";
import type { contextAskRpc, questionActionRpc } from "../shared/contracts";

export type ContextSource = {
  context(): ContextRequest[];
  subscribe(listener: () => void): () => void;
  askContext(input: RpcInput<typeof contextAskRpc>): Promise<{ request: ContextRequest }>;
  /** Your questions' acts (follow.question-action): the store takes the result at once. */
  questionAction?(input: RpcInput<typeof questionActionRpc>): Promise<{ request: ContextRequest; reply?: ContextRequest; taskId?: string }>;
  /** Reads the asks once. A 0.15 host has no feed, and the store starts empty, so a fresh panel would miss an ask. */
  refreshContext?(): Promise<void>;
  /** The first question card's read, in place of refreshContext: a fleet reads each copy once, not once per fleet it builds. */
  firstRead?(): Promise<void>;
};

let own: ContextSource | null = null;
let fleet: ContextSource | null = null;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

/** The mounted copy's own store (index.client.tsx, once at load; null when it stops). */
export function setContextSource(next: ContextSource | null): void { own = next; emit(); }
/** The fleet on screen's store (client/fleet.ts, setFleetRouter), or null when no fleet is drawn. */
export function setFleetContextSource(next: ContextSource | null): void { if (next === fleet) return; fleet = next; emit(); }
/** The store every question surface reads and acts through. */
export function contextSource(): ContextSource | null { return own ? fleet ?? own : null; }
export function subscribeContextSource(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener); }; }
