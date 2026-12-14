// Python in the browser, for notebooks: Pyodide (CPython compiled to WebAssembly) in a worker, so a
// long computation never freezes the canvas. One Python per page, shared by every notebook, like a
// kernel: variables a cell defines stay for the next. Packages a cell imports (numpy, matplotlib,
// sympy, pandas, scikit-learn…) are fetched the first time they're needed.

const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/";

export interface CellOutput {
  /** What it printed. */
  stdout: string;
  /** Warnings and the traceback, if it failed. */
  stderr: string;
  /** The value of its last line, as Python shows it. */
  result?: string;
  /** Plots it drew, as PNG data; an animation as GIF data. */
  images: string[];
  error?: boolean;
}

const WORKER = `
importScripts(${JSON.stringify(`${PYODIDE}pyodide.js`)});
let ready = (async () => {
  self.postMessage({ type: "status", text: "Starting Python…" });
  const py = await loadPyodide({ indexURL: ${JSON.stringify(PYODIDE)} });
  py.runPython(\`
import ast, sys, io, base64, traceback, json, warnings
# plt.show() has nowhere to show here; the figures are collected after each cell instead.
warnings.filterwarnings("ignore", message=".*non-interactive.*")
G = {"__name__": "__main__"}
# Animations: there's no ffmpeg here, so each one made in a cell plays as an animated GIF under it (drawn with
# Pillow). to_html5_video and to_jshtml give nothing to show instead of failing: the animation is shown all the same.
__anims = []
def __animations():
    import matplotlib.animation as A
    if getattr(A.Animation, "_saseo", False):
        return
    init = A.Animation.__init__
    def keep(self, *a, **k):
        init(self, *a, **k)
        __anims.append(self)
    A.Animation.__init__ = keep
    # An empty string that shows as nothing, so HTML(anim.to_jshtml()) still works.
    class Quiet(str):
        def __repr__(self):
            return ""
    A.Animation.to_html5_video = lambda self, *a, **k: Quiet()
    A.Animation.to_jshtml = lambda self, *a, **k: Quiet()
    A.Animation._repr_html_ = lambda self: ""
    A.Animation._saseo = True
__shown = []
def __ipython():
    # display(): an image passed to it is shown under the cell; anything else IPython would draw as HTML has
    # nothing to show here, rather than its "<... object>" text; plain values print, as a notebook shows them.
    try:
        import IPython.display as d
    except ImportError:
        d = None
    if d is not None and getattr(d, "_saseo", False):
        return
    def display(*objs, **k):
        for o in objs:
            if d is not None and isinstance(o, d.Image) and isinstance(getattr(o, "data", None), bytes):
                __shown.append(base64.b64encode(o.data).decode())
            elif type(o).__module__.startswith("IPython") or type(o).__module__.startswith("matplotlib"):
                pass
            elif repr(o):
                print(repr(o))
    if d is not None:
        d.display = display
        d._saseo = True
        try:
            import IPython.core.display_functions as f
            f.display = display
        except ImportError:
            pass
        return
    # No IPython at all: a stand-in, so a cell written for Jupyter still runs.
    import types
    class Shown:
        def __init__(self, *a, **k):
            pass
        def __repr__(self):
            return ""
    ip = types.ModuleType("IPython")
    # Matplotlib asks whether it's running inside IPython: no.
    ip.get_ipython = lambda: None
    d = types.ModuleType("IPython.display")
    d.HTML = d.Image = d.Video = d.Markdown = d.Math = Shown
    d.display = display
    d._saseo = True
    ip.display = d
    sys.modules["IPython"] = ip
    sys.modules["IPython.display"] = d
def __gif(anim):
    import matplotlib.animation as A
    path = "/tmp/__anim.gif"
    fps = max(1, min(30, round(1000 / (getattr(anim, "_interval", 100) or 100))))
    anim.save(path, writer=A.PillowWriter(fps=fps), dpi=80)
    with open(path, "rb") as f:
        return base64.b64encode(f.read()).decode()
def __run(src):
    out, err = io.StringIO(), io.StringIO()
    old = sys.stdout, sys.stderr
    sys.stdout, sys.stderr = out, err
    result, failed = None, False
    try:
        if "matplotlib" in sys.modules or "matplotlib" in src or "pyplot" in src:
            import matplotlib
            matplotlib.use("Agg")
            __animations()
        if "IPython" in sys.modules or "IPython" in src:
            __ipython()
        tree = ast.parse(src)
        last = None
        if tree.body and isinstance(tree.body[-1], ast.Expr):
            last = ast.Expression(tree.body.pop().value)
        exec(compile(tree, "<cell>", "exec"), G)
        if last is not None:
            v = eval(compile(last, "<cell>", "eval"), G)
            # IPython's display objects (HTML(...) and the like) have nothing to show here as text.
            if v is not None and repr(v) != "" and not type(v).__module__.startswith("IPython"):
                result = repr(v)
    except BaseException:
        failed = True
        lines = traceback.format_exc().splitlines()
        # Leave out the frames of this runner itself.
        keep = [l for l in lines if "__run" not in l and 'File "<exec>"' not in l]
        err.write("\\\\n".join(keep))
    finally:
        sys.stdout, sys.stderr = old
    images = list(__shown)
    __shown.clear()
    shown = set()
    while __anims:
        anim = __anims.pop(0)
        try:
            images.append(__gif(anim))
            shown.add(id(anim._fig))
        except BaseException as e:
            err.write("Couldn't play the animation: " + str(e))
    if "matplotlib.pyplot" in sys.modules:
        import matplotlib.pyplot as plt
        for n in plt.get_fignums():
            if id(plt.figure(n)) in shown:
                continue
            buf = io.BytesIO()
            plt.figure(n).savefig(buf, format="png", bbox_inches="tight", dpi=96)
            images.append(base64.b64encode(buf.getvalue()).decode())
        plt.close("all")
    return json.dumps({"stdout": out.getvalue(), "stderr": err.getvalue(), "result": result, "images": images, "error": failed})
\`);
  self.postMessage({ type: "status", text: "" });
  return py;
})();

// Notebook magics and shell lines (%matplotlib inline, !pip install …) mean nothing here.
const clean = (src) => src.split("\\n").filter((l) => !/^\\s*[%!]/.test(l)).join("\\n");

self.onmessage = async (e) => {
  const { id, code } = e.data;
  try {
    const py = await ready;
    const src = clean(code);
    self.postMessage({ type: "status", text: "Loading packages…" });
    await py.loadPackagesFromImports(src).catch(() => {});
    self.postMessage({ type: "status", text: "" });
    const out = JSON.parse(py.globals.get("__run")(src));
    self.postMessage({ type: "done", id, out });
  } catch (err) {
    self.postMessage({ type: "done", id, out: { stdout: "", stderr: String(err), images: [], error: true } });
  }
};
`;

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, (o: CellOutput) => void>();
const listeners = new Set<(status: string) => void>();
let status = "";

function start(): Worker {
  if (worker) return worker;
  worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" })));
  worker.onmessage = (e: MessageEvent<{ type: string; id?: number; out?: CellOutput; text?: string }>) => {
    if (e.data.type === "status") {
      status = e.data.text ?? "";
      for (const l of listeners) l(status);
    } else if (e.data.type === "done" && e.data.id !== undefined) {
      waiting.get(e.data.id)?.(e.data.out!);
      waiting.delete(e.data.id);
    }
  };
  return worker;
}

/** Runs a cell's code; resolves with what it printed, returned and drew. Cells run one at a time. */
export function runPython(code: string): Promise<CellOutput> {
  const w = start();
  const id = ++seq;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    w.postMessage({ id, code });
  });
}

/** Starts Python ahead of the first run (it takes a few seconds). */
export const warmPython = () => void start();

/** What Python is busy with ("Starting Python…", "Loading packages…"), or "". */
export function onPythonStatus(fn: (status: string) => void): () => void {
  listeners.add(fn);
  fn(status);
  return () => listeners.delete(fn);
}

/** Starts over: a fresh Python, with nothing defined. */
export function restartPython() {
  worker?.terminate();
  worker = null;
  for (const resolve of waiting.values()) resolve({ stdout: "", stderr: "Python was restarted.", images: [], error: true });
  waiting.clear();
  status = "";
  for (const l of listeners) l(status);
}
