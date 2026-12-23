# Abertura de culto · AD Paranoá

`abertura-culto-ad-paranoa.mp4`: 1920x1080, 30 fps, 64s. O fundo fecha em loop.

Para editar os textos, mexa em `fonte/index.html` (abra no navegador para ver a prévia). Para gerar de novo:

```
python3 fonte/trilha.py trilha.wav        # precisa de numpy e scipy
node fonte/render.js frames quadros       # precisa de playwright
ffmpeg -framerate 30 -i quadros/%05d.jpg -i trilha.wav -af loudnorm=I=-14:TP=-1.2 -ar 48000 -pix_fmt yuv420p -c:v libx264 -crf 20 -maxrate 6M -bufsize 12M -c:a aac -b:a 256k -t 64 abertura-culto-ad-paranoa.mp4
```

Fontes: Big Shoulders Display, Instrument Serif e Inter (licença OFL). Trilha original, sintetizada pelo script.
