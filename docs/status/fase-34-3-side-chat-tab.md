# Fase 34.3 — Side chat as a native tab (UI) — status

Branch: `fase-34-3-side-chat-tab` (base `origin/main` @ `6825429c`). State: **all 3 parts done; PR open, waiting for owner screenshot approval (do not merge).**

## Done (committed in this WIP commit)

- `apps/ui/src/lib/chat-sse.ts`: `StreamChatOptions.sideChat.serverId`. When set, the form sends `side_chat_of` and `side_chat_id` and omits `side_anchor` and `side_history` (the server loads history and is the single writer of `side_chats.messages`).
- `apps/ui/src/lib/side-chat/model.ts`: rewritten. A per-tab `SideChatTab` (id equals the server id), `fromServerTab` (keeps server message ids, parses `tool_activity` and `artifacts`), `MAIN_CHAT_BUSY_FOLDER`, `MAX_SIDE_CHAT_TABS`. The old panel and tab-list state, `toHistory`, `toStoredMessages` and `redirectQuestion` are removed.
- `apps/ui/src/lib/side-chat/api.ts`: rewritten. Tab CRUD, pending question, proposals (list, create, send, decline), side queue (list, update, remove), `submitSideActionResponse`, `PROPOSAL_LIMITS` (title 120, content 8000, files 50). The client no longer PATCHes messages.
- `apps/ui/src/lib/side-chat/store.ts`: rewritten as a per-`sideChatId` store (`useSideChatTab`, `ensureSideChat`, `loadSideChats`, `serverSideChatIds`, `createSideChat`, `deleteSideChat`, `refreshSideChat`, `sendSideChat`, `answerSideChatQuestion`, `isWaitingForAnswer`, `__devSeedSideChats`).

## Part 1 (done)

- `SideChatContent` (transcript, `QuestionCard`, `ChatArtifactAction` to `submitSideActionResponse`, busy-folder note, queue note, `ChatComposer variant="side"`, deleted state) and `SideChatTabPane`, mounted in `WorkspaceTabViewport`.
- `lib/side-chat/open.ts` `openSideChatTab`, used by the `+` menu and `openBtw` in `routes/chat.tsx`. "Up to 8 side chats per conversation" on `too_many`.
- Close action (D-8) in `workspace-provider.tsx` `closeTabAction` deletes the server row at once, no dialog; restore prunes with `serverSideChatIds`.
- The drawer is gone: layout, layout menu, `layout.ts`, `chat-side-chat.tsx`, `use-open-side-chat.ts`, `.side-chat-strip` CSS and the legacy `scripts/test-side-chat.ts` are deleted. `sidePanelOpen` is now `previewOpen` in `margin-explain`.
- Pop-out bridge and window carry only `conversationId` and render `SideChatContent`.
- `describe-error.ts` knows `side_chat_busy` and `main_chat_busy_folder`.
- Tests added: `side-chat-content.test.tsx`, `lib/side-chat/store.test.ts`; context-menu, window and bridge tests adapted.

## Part 2 (done)

- `lib/side-chat/card.ts` (`parseSideCard`), `MessageRow.side_card`, `ChatMessage.sideCard` (mapped in `lib/chat/persistence.ts`; old rows unchanged).
- `SideProposalCard` (editable title, content, files; D-7 counters; Send and Don't send), the manual "Send to main chat" button in `SideChatContent` (same card through `createProposal`).
- `FromSideChatCard` in the main transcript (`routes/chat.tsx`): open-tab link, disabled with a note when the tab was deleted, "Untrusted source" badge.
- `SideQueueBubbles` above the main composer with Edit and Remove (`sideQueueKey` in `lib/side-chat/api.ts`).
- Prefill path removed: `forwardToComposer` in `routes/__root.tsx`, `useSideChatWindowReturn` and its test. Tests: `components/side-chat-main-bridge.test.tsx`.
- Not verified: the main transcript does not yet reload by itself when a queued card is delivered; the bubble disappears on the next 3 s poll.

## Part 3 (done)

- IPC `side-chat:send-to-main` removed (main, preload, `lib/api.ts`, `units.test.mjs`, `e2e.mjs`, `forwardText` validation in `side-chat-window.mjs`); `side-chat-forward.test.mjs` deleted. Pop-out header: "Pop-out window. Closing it returns this tab to the workspace."; the window renders the shared `SideChatContent`.
- Main transcript reloads when a queued card is delivered: `SideQueueBubbles.onDelivered` -> `refreshActiveConversationMessages` (`lib/chat-store.ts`); user removals do not count as delivery.
- `rounded-card` (not a token) replaced by `rounded-xl` in the three part 2 components.
- Obsolete Electron scripts of the old drawer deleted (`l5-4`, `l5-5`, `side-chat-interaksi`, `revisi-3c-c-send-to-main`, `25c-8-tooltip-side-chat`), the `side-chat-open` ui-sweep scenario and the npm script.
- New tests: provider close without dialog (`workspace-side-chat-close.test.tsx`), viewport (`workspace-tab-viewport-side-chat.test.tsx`), `+` flow (`lib/side-chat/open.test.ts`), guard that drawer, IPC and prefill are gone (`side-chat-main-bridge.test.tsx`).
- Electron: `apps/desktop/test/fase-34-3-side-chat-tab-interaksi.mjs` (30 checks, real backend; the waiting question card and the queued bubble are simulated by fetch override because no model runs).

## Screenshots (1280x800, light and dark) in `../design/screenshots/fase-34-3-side-chat-tab/`

a. Side chat tab with transcript and waiting card: [light](../design/screenshots/fase-34-3-side-chat-tab/a-tab-side-chat-izin-light.png), [dark](../design/screenshots/fase-34-3-side-chat-tab/a-tab-side-chat-izin-dark.png)
b. Send to main confirmation card: [light](../design/screenshots/fase-34-3-side-chat-tab/b-konfirmasi-send-to-main-light.png), [dark](../design/screenshots/fase-34-3-side-chat-tab/b-konfirmasi-send-to-main-dark.png)
c. "From side chat" card in main: [light](../design/screenshots/fase-34-3-side-chat-tab/c-kartu-from-side-chat-light.png), [dark](../design/screenshots/fase-34-3-side-chat-tab/c-kartu-from-side-chat-dark.png)
d. Queue bubble above the composer: [light](../design/screenshots/fase-34-3-side-chat-tab/d-bubble-antrean-light.png), [dark](../design/screenshots/fase-34-3-side-chat-tab/d-bubble-antrean-dark.png)
e. Close a tab while a card waits, no dialog (owner decision 2026-12-16): before [light](../design/screenshots/fase-34-3-side-chat-tab/e-hapus-tab-menunggu-sebelum-light.png), [dark](../design/screenshots/fase-34-3-side-chat-tab/e-hapus-tab-menunggu-sebelum-dark.png); after [light](../design/screenshots/fase-34-3-side-chat-tab/e-hapus-tab-menunggu-sesudah-light.png), [dark](../design/screenshots/fase-34-3-side-chat-tab/e-hapus-tab-menunggu-sesudah-dark.png)
f. Side chat in a 2-pane split: [light](../design/screenshots/fase-34-3-side-chat-tab/f-split-2-pane-light.png), [dark](../design/screenshots/fase-34-3-side-chat-tab/f-split-2-pane-dark.png)

## Gates

typecheck clean; eslint 0 errors; `@works/desktop test` 97 pass; docs_sync, repo_hygiene, route_inventory and links OK. Full Vitest passes except two env-only failures on this Windows checkout (`styles-4-1` fails because `styles.css` is CRLF in the working tree while the index is LF; the other, `design-tokens` radius, was real and is fixed).

## Notes for the next session

- Backend contract (read-only for this phase) is summarized in the data layer files above. Create body for a side chat is `{anchor_message_id, messages: [], title?}`; the server returns `409 too_many_side_chats` at 8 and `409 side_chat_busy` for a second turn.
- Known limitation: undo of a closed side-chat tab is dropped because the server delete is final.
- Known limitation: `closeOtherTabs` and similar bulk closes do not delete the server rows.

## Revision 2026-12-16 (owner)

No confirmation when deleting a side chat tab, also while a permission or ask-user card waits (changes ADR D-8). `ConfirmDialog`, `closeConfirm` and `isWaitingForAnswer` are removed. Behavior is unchanged otherwise: the Run stops, the waiting card, proposals and undecided decisions are removed by the server cascade and count as denied, and files already written stay rollback-able from the parent checkpoint. No toast was added (no fitting pattern).
