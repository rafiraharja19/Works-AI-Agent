"""Tool session_search (15.4-a): pencarian lintas percakapan (FTS pesan + ringkasan)."""

import unittest

import run_context
import session_search
import tools_memory
from conversations import insert_message
from store import audit, chat_data, db


def conversation(title, messages=(), summary=None, archived=False):
    row = chat_data.create_conversation()
    cid = row["id"]
    db.execute("UPDATE conversations SET title = ?, running_summary = ?, archived = ? WHERE id = ?", (title, summary, int(archived), cid))
    for i, (role, text) in enumerate(messages):
        message = insert_message(cid, role, text)
        db.execute("UPDATE messages SET created_at = ? WHERE id = ?", (f"2026-10-2{i % 9}T10:00:00.000000+00:00", message["id"]))
    return cid


class SearchCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.current = conversation("Chat sekarang", [("user", "Kita bahas anggaran renovasi dapur lagi")])
        self.budget = conversation("Anggaran rumah", [("user", "Anggaran renovasi dapur kita 40 juta"), ("assistant", "Baik, anggaran renovasi dapur dicatat 40 juta rupiah")])
        self.trip = conversation("Rencana liburan", [("user", "Tiket pesawat ke Bali sudah dibeli")], summary="Keputusan: liburan ke Bali bulan Desember. Fakta: anggaran liburan 15 juta.")
        self.summary_only = conversation("Proyek skripsi", [("user", "halo")], summary="Keputusan: judul skripsi tentang energi terbarukan.")
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id=self.current))
        self.addCleanup(run_context._current.reset, token)

    def ids(self, results):
        return [item["conversation_id"] for item in results]


class SearchTests(SearchCase):
    def test_finds_messages_in_other_conversations_and_skips_the_current_one(self):  # C1-04
        results = session_search.search("anggaran renovasi dapur", exclude_conversation_id=self.current)
        self.assertEqual(self.ids(results), [self.budget])
        match = results[0]["matches"][0]
        self.assertEqual((results[0]["title"], match["role"] in ("user", "assistant")), ("Anggaran rumah", True))
        self.assertIn("renovasi", match["snippet"].lower())

    def test_the_current_conversation_can_be_included(self):  # C1-04
        results = session_search.search("anggaran renovasi dapur", exclude_conversation_id=None)
        self.assertEqual(set(self.ids(results)), {self.current, self.budget})

    def test_summaries_are_searched_too(self):  # C1-04
        results = session_search.search("skripsi energi terbarukan", exclude_conversation_id=self.current)
        self.assertEqual(self.ids(results), [self.summary_only])
        self.assertEqual(results[0]["matches"], [])
        self.assertIn("energi terbarukan", results[0]["summary_snippet"])

    def test_a_conversation_matching_by_message_and_summary_appears_once_with_both(self):  # C1-04
        results = session_search.search("liburan bali", exclude_conversation_id=self.current)
        self.assertEqual(self.ids(results).count(self.trip), 1)
        entry = next(item for item in results if item["conversation_id"] == self.trip)
        self.assertTrue(entry["summary_snippet"])

    def test_limit_is_respected_and_bounded(self):  # C1-04
        for index in range(12):
            conversation(f"Catatan {index}", [("user", f"catatan penting nomor {index}")])
        self.assertEqual(len(session_search.search("catatan penting", limit=3, exclude_conversation_id=self.current)), 3)
        self.assertLessEqual(len(session_search.search("catatan penting", limit=999, exclude_conversation_id=self.current)), session_search.MAX_RESULTS)

    def test_fts_operators_and_like_wildcards_cannot_be_injected(self):  # C1-04
        for hostile in ('anggaran" OR "x', "anggaran NEAR(a b)", "* OR *", "anggaran) -- ", "%", "_", "a_b"):
            session_search.search(hostile, exclude_conversation_id=self.current)  # tidak boleh melempar
        conversation("Garis bawah", summary="Fakta: kode proyek a_b dipakai.")
        conversation("Lain", summary="Fakta: kode axb dipakai.")
        titles = {item["title"] for item in session_search.search("a_b", exclude_conversation_id=self.current)}
        self.assertEqual(titles, {"Garis bawah"})  # "_" bukan wildcard

    def test_blank_queries_return_nothing(self):  # C1-04
        for query in ("", "   ", "!!!", None):
            self.assertEqual(session_search.search(query, exclude_conversation_id=None), [])

    def test_secrets_are_redacted_from_snippets_and_titles(self):  # C1-04
        secret = "sk-TEST1234567890abcdefghij"
        conversation(f"Kunci {secret}", [("user", f"kunci api saya {secret} jangan bocor")])
        text = str(session_search.search("kunci api", exclude_conversation_id=self.current))
        self.assertNotIn(secret, text)

    def test_snippets_are_capped_and_archived_conversations_are_flagged(self):  # C1-04
        conversation("Arsip lama", [("user", "kenangan " + "panjang " * 400)], archived=True)
        entry = session_search.search("kenangan", exclude_conversation_id=self.current)[0]
        self.assertTrue(entry["archived"])
        self.assertLessEqual(len(entry["matches"][0]["snippet"]), session_search.SNIPPET_CHARS + 2)

    def test_deleted_conversations_disappear(self):  # C1-04
        chat_data.delete_conversation(self.budget)
        self.assertEqual(session_search.search("anggaran renovasi dapur", exclude_conversation_id=self.current), [])


class ToolTests(SearchCase):
    def call(self, **args):
        return tools_memory.dispatch_memory_tool_call("session_search", args)[0]

    def test_tool_is_part_of_the_memory_tool_group(self):  # C1-04
        self.assertIn("session_search", tools_memory.MEMORY_TOOL_NAMES)
        self.assertIn("session_search", [d.name for d in tools_memory.MEMORY_TOOL.function_declarations])

    def test_results_are_marked_untrusted_and_exclude_this_conversation_by_default(self):  # C1-04
        result = self.call(query="anggaran renovasi dapur")
        self.assertIn("untrusted_notice", result)
        self.assertEqual([item["conversation_id"] for item in result["sessions"]], [self.budget])
        both = self.call(query="anggaran renovasi dapur", include_current=True)
        self.assertEqual({item["conversation_id"] for item in both["sessions"]}, {self.current, self.budget})

    def test_arguments_are_validated(self):  # C1-04
        self.assertEqual(self.call()["error"], "invalid_arguments")
        self.assertEqual(self.call(query="  ")["error"], "invalid_arguments")
        self.assertEqual(self.call(query="x" * 500)["error"], "invalid_arguments")
        self.assertEqual(self.call(query="anggaran", limit="banyak")["error"], "invalid_arguments")

    def test_audit_records_the_count_not_the_query(self):  # C1-04
        self.call(query="rahasia anggaran dapur")
        entry = audit.recent(1, "session_search")[0]
        self.assertEqual(entry["decision"], "allowed")
        self.assertNotIn("rahasia", str(entry))

    def test_incognito_has_no_conversation_to_exclude_but_still_works(self):  # C1-04
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t2", conversation_id=None))
        self.addCleanup(run_context._current.reset, token)
        self.assertTrue(self.call(query="anggaran renovasi dapur")["sessions"])

    def test_subagent_catalog_knows_the_tool_and_warns_about_it(self):  # C1-04
        import subagents

        self.assertIn("session_search", subagents.STATIC_TOOLS)
        self.assertIn("session_search", subagents.READ_LOCAL_TOOLS)


if __name__ == "__main__":
    unittest.main()
