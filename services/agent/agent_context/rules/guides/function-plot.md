---
name: function-plot
summary: Interactive plot of a math function
keywords: [grafik fungsi, plot fungsi!, plot the function!, graph of the function, kurva]
max_tokens: 500
---
Function plot
Curves of one variable "x" with sliders for the parameters.
<artifact type="parametric-chart" title="Quadratic curve">
{"series": [{"name": "y", "expression": "A*x^2 + B"}], "x_min": -10, "x_max": 10, "params": [{"name": "A", "label": "A", "min": -5, "max": 5, "default": 1, "step": 0.1}, {"name": "B", "label": "B", "min": -10, "max": 10, "default": 0, "step": 0.5}]}
</artifact>
- An expression uses only numbers, + - * / ^ %, parentheses, x, declared params, sin cos tan asin acos atan atan2 sqrt abs exp log log10 log2 pow min max floor ceil round sign sinh cosh tanh, and pi e tau. Any other name rejects the whole block.
- Each param has min < default < max and step > 0. At most 6 params and 4 series; series names are unique and share the sliders.
- "chart_kind": "line" (default, needs x_min and x_max), "bar", or "pie". "bar" and "pie" take "categories" (2 to 24 labels) instead of x_min and x_max; x is then the 0-based category index. "pie" takes exactly 1 series.
- A line plot has a built-in analysis button for roots and extrema.
- Anything needing free logic (maps, timers, many controls) is a mini-app.
