"""All the tutorials as one film, back to back: each opens on its own title, shown while it's said."""
import json, subprocess
items = json.load(open("cards/items.json"))
BG = "0xf6f4ee"
def ff(*a): subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *a], check=True)
def card(png, secs, out):
    ff("-loop", "1", "-t", str(secs), "-i", png, "-f", "lavfi", "-t", str(secs), "-i", "anullsrc=r=48000:cl=mono",
       "-filter_complex", f"[0:v]fps=30,scale=1920:1080,setsar=1,fade=in:st=0:d=0.3:color={BG},fade=out:st={secs-0.3}:d=0.3:color={BG}[v]",
       "-map", "[v]", "-map", "1:a", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "1", out)
# Each tutorial opens on its own title, shown while it's said: no separate cards between them.
parts = [f"out/saseo-tut{n}.mp4" for n, _t in items]
# The product first: "How to use Saseo in 5 minutes", on screen while it's said.
words = "build/open.wav"
ff("-i", "vo/t00_01.wav", "-af", "atempo=1.08,aresample=48000,aformat=channel_layouts=mono", words)
dw = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", words], capture_output=True, text=True).stdout)
secs = round(0.4 + dw + 0.6, 2)
ff("-loop", "1", "-t", str(secs), "-i", "cards/open.png", "-i", words,
   "-filter_complex", f"[0:v]fps=30,scale=1920:1080,setsar=1,fade=in:st=0:d=0.3:color={BG},fade=out:st={secs-0.3}:d=0.3:color={BG}[v];[1:a]adelay=400,apad,atrim=duration={secs}[a]",
   "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "1", "build/open.mp4")
parts.insert(0, "build/open.mp4")
ins = sum((["-i", p] for p in parts), [])
f = "".join(f"[{i}:v]fps=30,scale=1920:1080,setsar=1[v{i}];[{i}:a]aresample=48000,aformat=channel_layouts=mono[a{i}];" for i in range(len(parts)))
f += "".join(f"[v{i}][a{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=1:a=1[v][a]"
ff(*ins, "-filter_complex", f, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "out/saseo-tutorials.mp4")
d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", "out/saseo-tutorials.mp4"], capture_output=True, text=True).stdout)
print(f"{d:.1f} s ({int(d // 60)}:{int(d % 60):02d})")
