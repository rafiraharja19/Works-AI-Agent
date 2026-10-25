---
name: nested-metadata
description: Summarise spreadsheets and CSV files. Use when the user shares a table and wants totals, trends or a short written summary.
license: Apache-2.0
metadata:
  author: example-org
  version: 1.2
  tags: [data, csv, summary]
  openclaw:
    requires:
      bins: [python3]
    emoji: "📊"
  experimental: true
allowed-tools:
  - Read
  - Grep
  - Bash(python3:*)
---

# Spreadsheet summary

1. Read the file with the Read tool.
2. Compute the totals you need with `python3`.
3. Write a three-sentence summary and list any rows you could not parse.
