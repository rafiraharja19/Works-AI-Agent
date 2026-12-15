# Fase 34.3 — Side chat as a native tab (UI) — status

Branch: `fase-34-3-side-chat-tab` (base `origin/main` @ `6825429c`). State: **part 1 of 3 done (typecheck, lint and Vitest green). Parts 2 and 3 remain.**

## Done (committed in this WIP commit)

- `apps/ui/src/lib/chat-sse.ts`: `StreamChatOptions.sideChat.serverId`. When set, the form sends `side_chat_of` and `side_chat_id` and omits `side_anchor` and `side_history` (the server loads history and is the single writer of `side_chats.messages`).
- `apps/ui/src/lib/side-chat/model.ts`: rewritten. A per-tab `SideChatTab` (id equals the server id), `fromServerTab` (keeps server message ids, parses `tool_activity` and `artifacts`), `MAIN_CHAT_BUSY_FOLDER`, `MAX_SIDE_CHAT_TABS`. The old panel and tab-list state, `toHistory`, `toStoredMessages` and `redirectQuestion` are removed.
- `apps/ui/src/lib/side-chat/api.ts`: rewritten. Tab CRUD, pending question, proposals (list, create, send, decline), side queue (list, update, remove), `submitSideActionResponse`, `PROPOSAL_LIMITS` (title 120, content 8000, files 50). The client no longer PATCHes messages.
- `apps/ui/src/lib/side-chat/store.ts`: rewritten as a per-`sideChatId` store (`useSideChatTab`, `ensureSideChat`, `loadSideChats`, `serverSideChatIds`, `createSideChat`, `deleteSideChat`, `refreshSideChat`, `sendSideChat`, `answerSideChatQuestion`, `isWaitingForAnswer`, `__devSeedSideChats`).

## Part 1 (done)

- `SideChatContent` (transcript, `QuestionCard`, `ChatArtifactAction` to `submitSideActionResponse`, busy-folder note, queue note, `ChatComposer variant="side"`, deleted state) and `SideChatTabPane`, mounted in `WorkspaceTabViewport`.
- `lib/side-chat/open.ts` `openSideChatTab`, used by the `+` menu and `openBtw` in `routes/chat.tsx`. "Up to 8 side chats per conversation" on `too_many`.
- Delete confirm (D-8) in `workspace-provider.tsx` `closeTabAction`; restore prunes with `serverSideChatIds`.
- The drawer is gone: layout, layout menu, `layout.ts`, `chat-side-chat.tsx`, `use-open-side-chat.ts`, `.side-chat-strip` CSS and the legacy `scripts/test-side-chat.ts` are deleted. `sidePanelOpen` is now `previewOpen` in `margin-explain`.
- Pop-out bridge and window carry only `conversationId` and render `SideChatContent`.
- `describe-error.ts` knows `side_chat_busy` and `main_chat_busy_folder`.
- Tests added: `side-chat-content.test.tsx`, `lib/side-chat/store.test.ts`; context-menu, window and bridge tests adapted.

## Remaining for part 2

1. `side_card` mapping (`lib/conversations.ts` `MessageRow`, `lib/chat/persistence.ts` `mapRow`, chat message type). Old messages without it render as before.
2. `send_to_main` confirmation card (editable title, content, files, D-7 counters, Send and Don't send via `sendProposal` and `declineProposal`) and the manual "Send to main chat" button in `SideChatContent` (`createProposal`).
3. "From side chat" card in main chat (tab title, content, files, open-tab link disabled when the tab was deleted, untrusted marker) and the queue bubble above the main composer with Edit and Remove.
4. Remove the `setChatPrefill` path in `routes/__root.tsx` and `routes/chat.tsx` (`window-bridge-forward.test.tsx` still covers it).

## Remaining for part 3

1. Remove IPC `side-chat:send-to-main` (`apps/desktop/src/main.mjs`, `preload.cjs`, `lib/api.ts`, `apps/desktop/test/units.test.mjs`), the handlers in `workspace-provider.tsx`, the TODO in `window-bridge.ts` and `useSideChatWindowReturn(forwardToComposer)` in `__root.tsx`.
2. Rework the pop-out window (header, back to main; TODO in `side-chat-window.tsx`).
3. Tests still missing: provider delete-confirm (D-8), `+` menu flow, side-chat tab in `WorkspaceTabViewport`, guard test that drawer, prefill and IPC are gone, e2e.
4. Gates: `@works/desktop test`, hygiene, docs_sync, links. Electron test (33.x pattern) and six screenshots (light and dark, 1280x800) in `docs/design/screenshots/fase-34-3-side-chat-tab/`.
5. Sync the Fase 34.3 rows in `docs/PLAN.md` and `docs/design/rencana-fase-27-36.md`. Open the PR and wait for `ci-ok`.

## Notes for the next session

- Backend contract (read-only for this phase) is summarized in the data layer files above. Create body for a side chat is `{anchor_message_id, messages: [], title?}`; the server returns `409 too_many_side_chats` at 8 and `409 side_chat_busy` for a second turn.
- Known limitation: undo of a closed side-chat tab is dropped because the server delete is final.
- Known limitation: `closeOtherTabs` and similar bulk closes do not delete the server rows.
