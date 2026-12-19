101. **A Compass note quotes its source** (`a-compass-note-quotes-its-source`). Every note carries a quote that is a
   verbatim substring of the message it came from (whitespace folded), and that message's author, time and link,
   never the model's. Its keys are written in the message or come from the glossary. Its date comes from the words
   (`resolveUntil`, which wins unless the developer's reading notes name the phrase) or lies within 60 days. The model
   proposes and validation decides; a refused note is logged by rule code only. Guarded by
   `tests/compass-extract.test.ts`.
