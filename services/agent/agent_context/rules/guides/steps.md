---
name: steps
summary: Step-by-step tutorial
keywords: [tutorial, langkah demi langkah, step-by-step guide, step by step guide, panduan langkah]
max_tokens: 500
---
Steps
A tutorial, procedure, or troubleshooting guide read one page at a time. 3 to 10 steps, ideally 4 to 8.
<artifact type="carousel">
{"title": "Make a pivot table", "description": "Summarize sales rows in one table.", "slides": [{"stepNumber": 1, "title": "Clean the source data", "content": "One row per sale and one column per field. Remove blank rows.", "estimatedTime": "5 minutes", "checklist": ["Every column has a unique heading"], "warning": "An empty heading stops the pivot.", "codeBlock": "Date | Product | City | Amount"}, {"stepNumber": 2, "title": "Insert the pivot table", "content": "Select the data, then Insert > PivotTable."}, {"stepNumber": 3, "title": "Place the fields", "content": "Drag City to Rows and Amount to Values."}]}
</artifact>
- Each "content" is 60 to 180 words (at most 300): what to do, why, how, and one concrete example. Each slide is complete on its own.
- Titles name the action, not "Step 1". The first slide gives goal and prerequisites; the last one, how to check success.
- Optional per slide: stepNumber, estimatedTime, checklist, warning, codeBlock.
- Introduce it with one full sentence. Not for a short definition.
