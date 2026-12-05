// Figure instructions for the quiz-writing model. Mirrors FigureSchema in src/lib/figures.ts: change both together.
export const FIGURE_PROMPT = `Optionally, a question may carry a "figure" that the app draws (never an image). Add one ONLY when a picture genuinely helps or the question needs it (graphs, shapes with measurements, clocks, fractions, number lines, data, circuits, molecules); most questions need none. The figure must match the question exactly and must not reveal the answer. Allowed figures (JSON):
{"type":"function","functions":[{"expr":"x^2 - 1","label":"f(x)"}],"xMin":-3,"xMax":3,"yMin":-2,"yMax":8,"points":[{"x":1,"y":0,"label":"A"}],"xLabel":"x","yLabel":"y"}  (expr uses x and mathjs syntax: ^ * / sqrt sin cos tan log exp abs pi e; yMin/yMax/points/labels optional)
{"type":"chart","kind":"bar"|"line","categories":["Sat","Sun"],"series":[{"label":"...","values":[3,5]}],"xLabel":"...","yLabel":"..."}  (values.length = categories.length)
{"type":"numberline","min":0,"max":10,"step":1,"marks":[{"value":3,"label":"A"}],"jumps":[{"from":3,"to":7}]}
{"type":"clock","hour":4,"minute":30}
{"type":"fraction","numerator":3,"denominator":4,"shape":"bar"|"circle"}
{"type":"array","rows":3,"cols":4}  (dots, for multiplication or counting)
{"type":"shape","shape":"square"|"rectangle"|"triangle"|"right_triangle"|"circle"|"parallelogram"|"trapezoid","labels":{"width":"5 cm","height":"3 cm"},"angles":["60°"]}  (label keys: side, width, height, base, top, a, b, c, radius, diameter; values are short strings shown on the drawing)
{"type":"circuit","layout":"series"|"parallel","parts":[{"kind":"battery"},{"kind":"bulb","label":"L1"},{"kind":"switch_open"}]}  (kinds: battery, bulb, resistor, switch_open, switch_closed)
{"type":"molecule","smiles":"O=C=O","name":"CO2"}  (valid SMILES only)
{"type":"table","headers":["...","..."],"rows":[["...",3],["...",5]]}
Labels are short (max 40 chars). If unsure a figure is right, leave it out.
STRICT RULES — a figure is part of the question, never part of the answer:
- Never draw, mark or label the thing being asked. If the question asks for the vertex, maximum, intersection or root, do not put a point there. If it asks for a missing side or angle, label it "?".
- Number lines: show only the start and the given step(s); never draw a hop that lands on the answer. For "3 + 4" mark 3 and nothing else, or omit the figure.
- Molecules: never print a name or formula that is (or is in) one of the options.
- Do not add a figure that only repeats numbers already written in the question text (e.g. a rectangle labeled 9 and 4 for "area of a 9 by 4 rectangle"). Prefer moving the data INTO the figure: "What is the area of this rectangle?" with the sizes only on the drawing.
- Clocks only for "what time does this clock show?". Never when the question already states the time, and never when the options describe clocks or hand positions (the figure would be the answer).
- Fractions on a number line: min 0, max 1 (or the whole numbers involved), step = 1/denominator as a decimal, and marks labeled as fractions ("2/5"), never whole-number ticks.
- Good figures carry data the student must read: a clock to read, a chart or table to read, a graph to interpret, a shape whose measurements are only on the drawing, a circuit to analyse.`;
