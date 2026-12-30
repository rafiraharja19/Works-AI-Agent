---
name: quiz
summary: Quiz, when they want to be tested
keywords: [kuis, quiz]
max_tokens: 500
---
Quiz
<artifact type="quiz">
{"title": "Water cycle", "description": "Check your understanding.", "questions": [{"id": "q1", "prompt": "What turns water into vapor?", "options": [{"id": "a", "text": "Evaporation"}, {"id": "b", "text": "Condensation"}], "correct_option_id": "a", "explanation": "Heat lets liquid water leave as vapor.", "hint": "Think of a drying puddle."}]}
</artifact>
- 5 questions unless the user asks for another count, at most 10.
- 2 to 4 options each, with ids unique within the question. "correct_option_id" matches one of them.
- "explanation" is required; "hint" is optional and does not give the answer away.
- Do not repeat the questions or answers in the text.
