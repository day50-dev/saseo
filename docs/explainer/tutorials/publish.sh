#!/bin/sh
# Puts finished tutorials on the server: video, poster, title and length, captions. Usage: publish.sh 01 02 ...
set -e
cd "$(dirname "$0")"
for n in "$@"; do
  id="saseo-tut$n"
  title=$(python3 -c "import json;print([l['text'] for l in json.load(open('lines.json')) if l['id']=='t${n}_01'][0].rstrip('.'))")
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 out/$id.mp4)
  # The poster: a frame from about halfway, where the feature is on screen.
  ffmpeg -y -loglevel error -ss $(python3 -c "print(round($d * 0.45, 1))") -i out/$id.mp4 -frames:v 1 -q:v 3 out/$id.jpg
  python3 -c "import json,sys;json.dump({'videoId':'$id','title':sys.argv[1],'channel':'Saseo','duration':round($d),'description':'','thumbnail':'','embeddable':False},open('out/$id.json','w'))" "$title"
  scp -q out/$id.mp4 out/$id.jpg out/$id.json out/$id.captions.json 10.0.0.1:.local/share/saseo/videos/
  echo "published $id: $title ($(printf %.0f $d) s)"
done
