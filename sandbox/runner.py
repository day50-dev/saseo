# Runs cells sent as JSON lines on stdin ({"code": ...}) in one namespace, like a notebook kernel;
# answers each with one JSON line: stdout, stderr, the last line's value, plots (PNG; an animation as a GIF), error.
import ast, base64, errno, io, json, os, sys, traceback, warnings
warnings.filterwarnings("ignore", message=".*non-interactive.*")
G = {"__name__": "__main__"}
real = sys.stdout


def lock_down():
    """
    Before any cell runs, the kernel is told to refuse this process (and anything it forks) starting another
    program: no execve, so whatever a cell does, even with code it smuggles in, it can't get a shell or run a
    tool. Nor make sockets, trace another process, or make namespaces. In the container (SASEO_LOCKDOWN=1) a
    runner that can't do this stops rather than run unguarded.
    """
    try:
        import seccomp

        f = seccomp.SyscallFilter(defaction=seccomp.ALLOW)
        for call in ["execve", "execveat", "ptrace", "process_vm_readv", "process_vm_writev", "socket", "socketpair",
                     "unshare", "setns", "mount", "umount2", "pivot_root", "chroot", "bpf", "userfaultfd",
                     "perf_event_open", "keyctl", "add_key", "request_key", "personality"]:
            try:
                f.add_rule(seccomp.ERRNO(errno.EPERM), call)
            except Exception:
                pass  # Not on this machine.
        f.load()
        return True
    except Exception as e:
        if os.environ.get("SASEO_LOCKDOWN") == "1":
            real.write(json.dumps({"stdout": "", "stderr": f"The sandbox couldn't lock itself down ({e}); it won't run code unguarded.", "result": None, "images": [], "error": True}) + "\n")
            real.flush()
            sys.exit(1)
        return False


# Animations: there's no video maker here (nothing can be started), so each one made in a cell is drawn as an
# animated GIF with Pillow, in this process. to_html5_video and to_jshtml give an empty string that shows as
# nothing; IPython isn't here, so a stand-in lets cells written for Jupyter run, its display() quiet for what
# would need a web page.
anims, shown = [], []


class Quiet(str):
    def __repr__(self):
        return ""


def prepare(src):
    if "matplotlib" in src or "pyplot" in src or "matplotlib" in sys.modules:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.animation as A
        if not getattr(A.Animation, "_saseo", False):
            init = A.Animation.__init__

            def keep(self, *a, **k):
                init(self, *a, **k)
                anims.append(self)

            A.Animation.__init__ = keep
            A.Animation.to_html5_video = lambda self, *a, **k: Quiet()
            A.Animation.to_jshtml = lambda self, *a, **k: Quiet()
            A.Animation._repr_html_ = lambda self: ""
            A.Animation._saseo = True
    if "IPython" in src and "IPython" not in sys.modules:
        import types

        class Shown:
            def __init__(self, *a, **k):
                self.data = k.get("data", a[0] if a else None)

            def __repr__(self):
                return ""

        def display(*objs, **k):
            for o in objs:
                if isinstance(o, Shown) and isinstance(o.data, bytes):
                    shown.append(base64.b64encode(o.data).decode())
                elif isinstance(o, Shown) or type(o).__module__.startswith("matplotlib"):
                    pass
                elif repr(o):
                    print(repr(o))

        ip = types.ModuleType("IPython")
        ip.get_ipython = lambda: None
        # matplotlib asks which IPython it is (for a figure's backend); a recent one, with no shell running.
        ip.version_info = (8, 30, 0, "")
        ip.__version__ = "8.30.0"
        d = types.ModuleType("IPython.display")
        d.HTML = d.Image = d.Video = d.Markdown = d.Math = d.Latex = d.SVG = Shown
        d.display = display
        ip.display = d
        sys.modules["IPython"] = ip
        sys.modules["IPython.display"] = d


def gif(anim):
    import matplotlib.animation as A
    path = "/tmp/__anim.gif"
    fps = max(1, min(30, round(1000 / (getattr(anim, "_interval", 100) or 100))))
    anim.save(path, writer=A.PillowWriter(fps=fps), dpi=80)
    with open(path, "rb") as f:
        return base64.b64encode(f.read()).decode()


# What cells use most, loaded before the lock (their first import reads and maps files, which still works after,
# but there's no reason to wait).
for m in ("numpy", "matplotlib.pyplot", "matplotlib.animation"):
    try:
        __import__(m)
    except Exception:
        pass
lock_down()
for line in sys.stdin:
    src = json.loads(line).get("code", "")
    src = "\n".join(l for l in src.split("\n") if not l.lstrip().startswith(("%", "!")))
    out, err = io.StringIO(), io.StringIO()
    sys.stdout, sys.stderr = out, err
    result, failed = None, False
    try:
        prepare(src)
        tree = ast.parse(src)
        # A cell's last line is its value, shown, unless it ends in ";" (as in Jupyter, where that hides it).
        quiet = src.rstrip().endswith(";")
        last = ast.Expression(tree.body.pop().value) if tree.body and isinstance(tree.body[-1], ast.Expr) and not quiet else None
        exec(compile(tree, "<cell>", "exec"), G)
        if last is not None:
            v = eval(compile(last, "<cell>", "eval"), G)
            if v is not None and repr(v) != "" and not type(v).__module__.startswith("IPython"):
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
    images = shown[:]
    shown.clear()
    done = set()
    while anims:
        anim = anims.pop(0)
        try:
            images.append(gif(anim))
            done.add(id(anim._fig))
        except BaseException as e:
            err.write(f"Couldn't play the animation: {e}")
    if "matplotlib.pyplot" in sys.modules:
        import matplotlib.pyplot as plt
        for n in plt.get_fignums():
            if id(plt.figure(n)) in done:
                continue
            buf = io.BytesIO()
            plt.figure(n).savefig(buf, format="png", bbox_inches="tight", dpi=96)
            images.append(base64.b64encode(buf.getvalue()).decode())
        plt.close("all")
    real.write(json.dumps({"stdout": out.getvalue()[-20000:], "stderr": err.getvalue()[-8000:], "result": result if result is None else result[:8000], "images": images[:4], "error": failed}) + "\n")
    real.flush()
