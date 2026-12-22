"""A tutorial: each group of narration lines over its own shots from the take, fitted to the words
(sped up or slowed within limits, the last frame held if still short), groups joined with hard cuts,
a fade in and out through the canvas colour. Run from the tutorial folder (takes/, vo/).
Usage: tut_compose.py <config.json> <out.mp4>
config: {"take": "t01-term", "groups": [{"lines": ["t01_01", ...], "shots": [[a, b, crop], ...]}]}
A shot's crop is [x, y, w, h] of the 1920x1080 frame (16:9), scaled up to fill it; null for all of it."""
import json, os, subprocess, sys
D = os.getcwd()
cfg = json.load(open(sys.argv[1]))
out = sys.argv[2]
W = f"{D}/build"
os.makedirs(W, exist_ok=True)
TEMPO, GAP, LEAD, TAIL, FADE, MINS, MAXS = 1.08, 0.4, 0.5, 0.9, 0.35, 0.5, 1.8
BG = "0xf6f4ee"
def dur(p): return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], capture_output=True, text=True).stdout)
def ff(*a): subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *a], check=True)
name = os.path.splitext(os.path.basename(out))[0]
take = f"{D}/takes/{cfg['take']}.webm"
parts, report = [], []
# What's said, with when: for the video's transcript (and "Stop here and ask").
texts = {l["id"]: l["text"].replace("Sahso", "Saseo") for l in json.load(open(f"{D}/lines.json"))}
caps, clock = [], 0.0
groups = cfg["groups"]
for g, grp in enumerate(groups):
    first, last = g == 0, g == len(groups) - 1
    # The words: each line a touch quicker (pitch kept), a breath between lines.
    words = f"{W}/{name}_{g}.wav"
    ins, fl = [], []
    for i, l in enumerate(grp["lines"]):
        ins += ["-i", f"{D}/vo/{l}.wav"]
        fl.append(f"[{i}:a]atempo={TEMPO},aresample=48000,aformat=channel_layouts=mono,apad=pad_dur={GAP}[s{i}]")
    fl.append("".join(f"[s{i}]" for i in range(len(grp["lines"]))) + f"concat=n={len(grp['lines'])}:v=0:a=1[o]")
    ff(*ins, "-filter_complex", ";".join(fl), "-map", "[o]", words)
    lead = LEAD if first else 0
    at = clock + lead
    for l in grp["lines"]:
        caps.append({"t": round(at, 2), "text": texts.get(l, "")})
        at += dur(f"{D}/vo/{l}.wav") / TEMPO + GAP
    need = lead + dur(words) + (TAIL if last else 0)
    shots = grp["shots"]
    # A shot may name its own take as a fourth entry.
    shots = [(x[0], x[1], x[2], x[3] if len(x) > 3 else cfg["take"]) for x in shots]
    pic = sum(b - a for a, b, _c, _t in shots)
    s = min(MAXS, max(MINS, pic / need))
    total = max(need, pic / s)
    vin, vf = [], []
    for i, (a, b, c, tk) in enumerate(shots):
        vin += ["-ss", f"{a}", "-t", f"{b - a}", "-i", f"{D}/takes/{tk}.webm"]
        crop = f"crop={c[2]}:{c[3]}:{c[0]}:{c[1]}," if c else ""
        vf.append(f"[{i}:v]fps=30,{crop}scale=1920:1080:flags=lanczos,setsar=1,setpts=PTS-STARTPTS[v{i}]")
    hold = total - pic / s
    fades = (f",fade=in:st=0:d={FADE}:color={BG}" if first else "") + (f",fade=out:st={total - FADE:.3f}:d={FADE}:color={BG}" if last else "")
    # Footage slowed a lot (a still moment under a long line) gets a slow push-in, so something moves.
    push = f",fps=30,zoompan=z='min(1+0.0009*on,1.12)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1920x1080:fps=30" if s < 0.75 else ""
    vf.append("".join(f"[v{i}]" for i in range(len(shots))) + f"concat=n={len(shots)}:v=1:a=0,setpts=PTS/{s},fps=30,tpad=stop_mode=clone:stop_duration={hold + 0.1:.3f},trim=duration={total:.3f}{push}{fades}[v]")
    part = f"{W}/{name}_{g}.mp4"
    ff(*vin, "-i", words, "-filter_complex", ";".join(vf) + f";[{len(shots)}:a]adelay={int(lead * 1000)},apad,atrim=duration={total:.3f}[a]",
       "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30", "-video_track_timescale", "15360", "-c:a", "aac", "-ar", "48000", part)
    parts.append(part)
    clock += total
    report.append(f"group {g}: words {dur(words):5.2f}  picture {pic:5.2f}  speed {s:4.2f}  hold {hold:4.2f}  -> {total:5.2f}")
with open(f"{W}/{name}.txt", "w") as f:
    for p in parts: f.write(f"file '{p}'\n")
# Its title is on screen while it's said (not said and then shown): the card covers the picture
# until the next line starts, then fades to the footage.
card = f"{D}/cards/plain-{name[-2:]}.png"
if os.path.exists(card) and len(caps) > 1:
    joined = f"{W}/{name}.joined.mp4"
    ff("-f", "concat", "-safe", "0", "-i", f"{W}/{name}.txt", "-c", "copy", joined)
    T = max(1.0, caps[1]["t"] - 0.1)
    ff("-i", joined, "-loop", "1", "-t", f"{T:.2f}", "-i", card,
       "-filter_complex", f"[1:v]fps=30,format=yuva420p,fade=out:st={T - 0.35:.2f}:d=0.35:alpha=1[c];[0:v][c]overlay=eof_action=pass[v]",
       "-map", "[v]", "-map", "0:a", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", out)
else:
    ff("-f", "concat", "-safe", "0", "-i", f"{W}/{name}.txt", "-c", "copy", "-movflags", "+faststart", out)
json.dump(caps, open(os.path.splitext(out)[0] + ".captions.json", "w"))
print("\n".join(report)); print(f"total {dur(out):.1f} s -> {out}")
