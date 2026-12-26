#!/bin/sh
# Médias de test du programme : formes abstraites, trois notes douces et une fiche vide. Ni bébé, ni visage, ni conseil.
# Lancer depuis la racine du projet : sh design/outils/medias-test.sh. Demande ffmpeg, et Playwright pour la fiche.
set -e
D=media-local; T=24
FONT=$(fc-match -f '%{file}' 'DejaVu Sans:bold')
# Trois fenêtres qui s'allument l'une après l'autre, et le mot TEST
SCENE="color=c=0xf9d3cf:s=1280x720:r=24:d=$T,drawbox=x=0:y=640:w=1280:h=80:color=0xec93ab:t=fill"
for i in 0 1 2; do
  X=$((190 + i * 330)); ON=$((3 + i * 7))
  SCENE="$SCENE,drawbox=x=$((X - 14)):y=126:w=268:h=428:color=0xfffbf6:t=fill,drawbox=x=$X:y=140:w=240:h=400:color=0xd9cff0:t=fill,drawbox=x=$X:y=140:w=240:h=400:color=0xfbebbe:t=fill:enable='gte(t,$ON)'"
done
SCENE="$SCENE,drawtext=fontfile=$FONT:text='TEST':fontcolor=0x3a2e4a:fontsize=52:x=60:y=44"
SOUND="sine=f=262:d=$T,volume=0.12[a];sine=f=330:d=$T,volume=0.08[b];sine=f=392:d=$T,volume=0.06[c];[a][b][c]amix=3:normalize=0,tremolo=f=0.2:d=0.6,afade=t=in:d=2,afade=t=out:st=$((T - 2)):d=2"
ffmpeg -v error -y -filter_complex "$SOUND" -c:a libmp3lame -b:a 64k -ac 1 -map_metadata -1 $D/demo.mp3
for H in 360 720; do
  B=$([ $H = 360 ] && echo 120k || echo 300k)
  ffmpeg -v error -y -f lavfi -i "$SCENE" -i $D/demo.mp3 -vf scale=-2:$H -c:v libx264 -preset veryfast -b:v $B -pix_fmt yuv420p -g 48 -c:a aac -b:a 64k -shortest -movflags +faststart -map_metadata -1 $D/demo-$H.mp4 &
  ffmpeg -v error -y -f lavfi -i "$SCENE" -i $D/demo.mp3 -vf scale=-2:$H -c:v libvpx-vp9 -deadline realtime -cpu-used 6 -b:v $B -g 48 -c:a libopus -b:a 48k -shortest -map_metadata -1 $D/demo-$H.webm &
done
wait
node design/outils/fiche-test.mjs $D/demo.pdf
ls -la $D
