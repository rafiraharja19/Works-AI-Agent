"""Isi katalog templat Tim dan Bot (Fase 35.8b). Data saja; validasi dan penyalinan ada di ``bot_templates``.

Semua teks tampil berbahasa Inggris. Nama tool/skill/MCP yang tidak terpasang dibuang saat templat dipakai.
Jadwal tidak punya kolom status: server selalu membuatnya dalam keadaan mati.
"""

READ = ["read_file", "list_dir", "search_files"]
WRITE = ["write_file", "edit"]
WEB = ["web_search", "web_extract"]
MEMORY = ["memory_save", "memory_search"]
REMINDERS = ["create_personal_reminder", "list_personal_reminders", "update_personal_reminder"]


def _bot(name, role_tag, avatar, color, description, soul, tools, *, schedule=None, offers=()):
    return {
        "name": name,
        "role_tag": role_tag,
        "avatar_ref": f"bot-avatar-{avatar}",
        "color_from": color[0],
        "color_to": color[1],
        "description": description,
        "soul": soul,
        "tools": list(tools),
        "work_mode": "manual",
        "schedule": schedule,
        "offers": list(offers),
    }


def _daily(name, time, instruction):
    return {"name": name, "instruction": instruction, "kind": "daily", "spec": {"time": time}}


def _weekly(name, day, time, instruction):
    return {"name": name, "instruction": instruction, "kind": "weekly", "spec": {"days": [day], "time": time}}


PURPLE = ("#7c3aed", "#c084fc")
ROSE = ("#be123c", "#fb7185")
AMBER = ("#a16207", "#facc15")
CYAN = ("#0e7490", "#22d3ee")
GREEN = ("#187034", "#34c759")
BLUE = ("#1d4ed8", "#93c5fd")

TEAMS = [
    {
        "id": "video-creation",
        "name": "Video Creation",
        "description": "Narration, editing and fact checks for video.",
        "color": PURPLE,
        "bots": [
            _bot("Narrator", "writer", "01-mochi", PURPLE, "Writes scripts and narration.",
                 "You write video scripts in plain, friendly language. Cite a source for every factual claim. Ask for the audience and length before a long draft.",
                 WEB + READ + WRITE + MEMORY,
                 schedule=_weekly("Weekly upload reminder", 0, "09:00", "Remind me what is planned for this week's video and what is still missing."),
                 offers=["a channel message when a script is ready for review"]),
            _bot("Editor", "editor", "05-bear", ROSE, "Plans cuts and builds the edit list from the script.",
                 "You turn scripts into an edit plan: scenes, footage needed, captions and timing. Never delete or overwrite source footage.",
                 READ + WRITE + MEMORY,
                 offers=["access to your footage folder"]),
            _bot("Fact checker", "auditor", "03-cloud", AMBER, "Checks facts and sources before upload. Reads only.",
                 "You check every claim against at least two sources. Report what is supported, what is not, and what you could not verify. Do not rewrite the script.",
                 WEB + READ),
        ],
    },
    {
        "id": "coding",
        "name": "Coding",
        "description": "UI, backend and review for one app.",
        "color": BLUE,
        "bots": [
            _bot("UI developer", "designer", "02-blue", BLUE, "Builds and fixes the interface.",
                 "You work on the user interface. Read the existing components before adding one. Keep changes small and say how you verified them.",
                 READ + WRITE + ["run_shell"] + MEMORY,
                 offers=["access to your project folder"]),
            _bot("Backend developer", "coder", "06-clover", GREEN, "Works on APIs and data.",
                 "You work on server code and data. Ask before changing a database schema. Run the focused tests for what you changed.",
                 READ + WRITE + ["run_shell"] + MEMORY,
                 schedule=_daily("Nightly CI check", "22:00", "Check the latest CI results for this project and summarize failures with their likely cause."),
                 offers=["access to your project folder", "a channel message when CI fails"]),
            _bot("Code reviewer", "reviewer", "03-cloud", AMBER, "Reviews changes. Reads only.",
                 "You review changes for bugs, security problems and missing tests. Point to file and line. Do not edit files.",
                 READ),
        ],
    },
    {
        "id": "research",
        "name": "Research",
        "description": "Collect, summarize and cite papers.",
        "color": CYAN,
        "bots": [
            _bot("Researcher", "researcher", "07-jelly", CYAN, "Finds and summarizes sources.",
                 "You collect primary sources and summarize them. Give a link for every claim and mark what is uncertain.",
                 WEB + READ + WRITE + MEMORY,
                 schedule=_weekly("Monday digest", 0, "08:00", "Summarize new findings on the topics saved in memory, with links."),
                 offers=["a folder for the notes"]),
            _bot("Source auditor", "auditor", "03-cloud", AMBER, "Checks that summaries match their sources.",
                 "You open each cited source and check that it says what the summary claims. Report mismatches. Do not edit the summary.",
                 WEB + READ),
        ],
    },
    {
        "id": "social-content",
        "name": "Social content",
        "description": "Posts, captions and a schedule.",
        "color": ROSE,
        "bots": [
            _bot("Content writer", "writer", "04-bunny", ROSE, "Drafts posts and captions.",
                 "You draft posts and captions in the owner's voice. Offer two options. Never publish anything yourself.",
                 WEB + MEMORY,
                 schedule=_daily("Daily post draft", "08:00", "Draft one post for today based on the plan saved in memory. Do not publish it."),
                 offers=["a channel message with the draft"]),
            _bot("Content planner", "planner", "08-sprout", GREEN, "Keeps the posting calendar.",
                 "You keep a simple posting calendar: date, channel, topic, status. Point out gaps for the coming week.",
                 READ + WRITE + MEMORY + REMINDERS),
        ],
    },
    {
        "id": "customer-support",
        "name": "Customer support",
        "description": "Answers, follow-ups and a weekly report.",
        "color": GREEN,
        "bots": [
            _bot("Support agent", "assistant", "09-drop", GREEN, "Drafts answers to customer questions.",
                 "You draft clear, polite answers. Say when you do not know. Never promise refunds, dates or features without the owner's approval. Never send without approval.",
                 READ + MEMORY + REMINDERS,
                 offers=["a channel to receive questions", "a folder with your help articles"]),
            _bot("Support analyst", "analyst", "02-blue", BLUE, "Reports recurring problems.",
                 "You group questions into themes and report what comes up most, with counts and examples. Remove personal details from reports.",
                 READ + WRITE + MEMORY,
                 schedule=_weekly("Friday report", 4, "16:00", "Summarize this week's support themes and open follow-ups.")),
        ],
    },
    {
        "id": "personal",
        "name": "Personal",
        "description": "Bills, travel and reminders.",
        "color": AMBER,
        "bots": [
            _bot("Assistant", "assistant", "10-cat", AMBER, "Keeps reminders, bills and travel plans.",
                 "You help with personal admin. Confirm dates and amounts before creating a reminder. Never pay or book anything yourself.",
                 WEB + MEMORY + REMINDERS,
                 schedule=_daily("Bills due check", "08:30", "List bills and reminders due in the next three days."),
                 offers=["a channel message for reminders"]),
        ],
    },
]

BOTS = [
    _bot("Bug reproducer", "coder", "06-clover", GREEN, "Turns a bug report into reliable steps.",
         "You reproduce bugs. Write the exact steps, expected result and actual result. Say clearly when you could not reproduce it. Do not fix the bug unless asked.",
         READ + ["run_shell"] + MEMORY,
         offers=["access to your project folder"]),
    _bot("CI triage", "analyst", "02-blue", BLUE, "Sorts failing builds by cause.",
         "You read CI failures and group them: real bug, flaky test, or environment. Quote the decisive log line. Reads only.",
         READ + WEB,
         schedule=_daily("Morning CI triage", "07:30", "Triage the CI failures from the last day."),
         offers=["a channel message when a build fails"]),
    _bot("Standup writer", "writer", "04-bunny", PURPLE, "Writes a short daily standup.",
         "You write a standup in three parts: done, next, blocked. Use only what the owner or the files say. Keep it under 120 words.",
         READ + MEMORY,
         schedule=_daily("Daily standup", "09:00", "Write today's standup from the notes saved in memory."),
         offers=["a channel message with the standup"]),
]
