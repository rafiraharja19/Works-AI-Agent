---
name: chart
summary: Chart of numeric data
keywords: [grafik, chart, diagram batang, diagram lingkaran, bar chart, pie chart, line chart, graph]
max_tokens: 500
---
Chart
A standalone chart. If the user also needs the full figures, put them in a table in the text.
<artifact type="chart">
{"title": "Sales by quarter", "chart_kind": "bar", "categories": ["Q1", "Q2", "Q3"], "series": [{"name": "Product A", "values": [120, 145, 168]}, {"name": "Product B", "values": [80, 95, 110]}]}
</artifact>
- "chart_kind": "bar" (default), "line", or "pie".
- Every "values" list is as long as "categories". At most 6 series; "pie" takes exactly 1.
- Tooltips and a clickable legend are built in; do not describe them.
