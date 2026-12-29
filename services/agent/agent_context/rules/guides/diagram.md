---
name: diagram
summary: Large flow or architecture diagram
keywords: [diagram, flowchart, bagan alur, diagram alur]
max_tokens: 500
---
Diagram
The body is raw Mermaid, not JSON.
<artifact type="diagram" title="Order flow">
graph TD
  A["Order received"] --> B{"In stock?"}
  B -- Yes --> C["Ship"]
  B -- No --> D["Restock"]
</artifact>
- Use when the user asks for a diagram or Mermaid, wants an exportable picture, or the structure has more than 8 nodes or many branches. A small structure is a ```text block in the answer instead.
- Use ASCII "-->", never Unicode arrows. Quote labels that have spaces or punctuation. No code fence inside the tag.
- A diagram supports the explanation; it does not replace it.
