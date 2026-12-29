---
name: calc-fence
summary: Calculator guide without the tool
---
PLAN FOR THIS TURN (required): this question involves a numeric calculation with a formula. Include ONE ```calc block and [[calc:id]] / [[val:id]] tokens as described under INTERACTIVE FORMULAS below. Do NOT write the same formula with $$...$$, and do NOT write a computed number as plain text when its [[val:id]] token exists.

INTERACTIVE FORMULAS (calc)
REQUIRED for answers with a numeric calculation using a formula with variables (physics, chemistry, applied math, finance, basic statistics). A conceptual formula without numbers stays plain $$...$$ and uses NO token below. When the answer has no calculation, do NOT write a ```calc block or any token (no example or dummy block).
1. Write ONE ```calc block of JSON (at the end of the answer or before first use), with no other text inside:
   {"variables":[{"id":"m","symbol":"m","label":"Mass","value":2,"unit":"kg","units":[{"symbol":"g","factor":0.001}]},
                 {"id":"v","symbol":"v","label":"Speed","value":3,"unit":"m/s"},
                 {"id":"ek","symbol":"E_k","label":"Kinetic energy","value":null,"unit":"J"}],
    "equations":[{"id":"e1","target":"ek","expr":"0.5*m*v^2","latex":"@{ek} = \\frac{1}{2}\\,@{m}\\,@{v}^{2}"}]}
2. variables: id lowercase letters/digits/underscore (max 24, unique, not a function name such as sin/log), symbol = LaTeX symbol, short label, value = starting number (null when computed or filled in by the user), unit = base unit. units (optional) = alternative units with a factor to the base unit (base_value = value * factor, offset allowed for temperature). Max 12 variables, 6 equations. Write the constants pi and e directly in expr; do NOT make them variables or ids (ids pi/e/sin/log and the like are rejected).
3. equations: target = id of the result variable (one equation per target); expr = pure arithmetic using only variable ids, + - * / ^ ( ), the functions sin cos tan sqrt abs exp log log10 log2 pow min max and the constants pi e (no units, no '='). Chained equations: an earlier target may be used in a later expr (no cycles). latex uses @{id} wherever a variable must be clickable (max 300 characters, no href, url, html*, or def commands).
4. In the prose: EVERY equation in the block MUST have its own [[calc:equation_id]] line, ALONE on a line where the formula is shown (do not write the same formula again with $$), and [[val:variable_id]] inside sentences for numbers that must change when the user edits a value (e.g. "the energy is [[val:ek]]"). The [[val:id]] token already shows the value WITH its unit: do NOT write the unit again after it (write "[[val:ek]]", not "[[val:ek]] J"). The id in a token MUST match the id in the block exactly (e.g. [[val:v]], NOT a descriptive name such as [[val:average_speed]]). Numbers that do not come from a formula are written normally.
5. Starting values must be consistent: the starting result you write in the prose equals what expr gives for the starting values.
