# Runs cells sent as JSON lines on stdin ({"code": ...}) in one namespace, like a notebook kernel;
# answers each with one JSON line: stdout, stderr, the last line's value, PNG plots, error.
import ast, base64, io, json, sys, traceback, warnings
warnings.filterwarnings("ignore", message=".*non-interactive.*")
G = {"__name__": "__main__"}
real = sys.stdout
for line in sys.stdin:
    src = json.loads(line).get("code", "")
    src = "\n".join(l for l in src.split("\n") if not l.lstrip().startswith(("%", "!")))
    out, err = io.StringIO(), io.StringIO()
    sys.stdout, sys.stderr = out, err
    result, failed = None, False
    try:
        tree = ast.parse(src)
        last = ast.Expression(tree.body.pop().value) if tree.body and isinstance(tree.body[-1], ast.Expr) else None
        exec(compile(tree, "<cell>", "exec"), G)
        if last is not None:
            v = eval(compile(last, "<cell>", "eval"), G)
            if v is not None:
                result = repr(v)
    except BaseException:
        failed = True
        # From the cell's own frames on: this runner's aren't theirs.
        t, e, tb = sys.exc_info()
        while tb is not None and tb.tb_frame.f_code.co_filename != "<cell>":
            tb = tb.tb_next
        err.write("".join(traceback.format_exception(t, e, tb)))
    finally:
        sys.stdout, sys.stderr = real, sys.__stderr__
    images = []
    if "matplotlib.pyplot" in sys.modules:
        import matplotlib.pyplot as plt
        for n in plt.get_fignums():
            buf = io.BytesIO()
            plt.figure(n).savefig(buf, format="png", bbox_inches="tight", dpi=96)
            images.append(base64.b64encode(buf.getvalue()).decode())
        plt.close("all")
    real.write(json.dumps({"stdout": out.getvalue()[-20000:], "stderr": err.getvalue()[-8000:], "result": result if result is None else result[:8000], "images": images[:4], "error": failed}) + "\n")
    real.flush()
