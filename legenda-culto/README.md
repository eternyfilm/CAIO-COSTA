# Chamada de Culto

Sobe o vídeo do pastor, sai legendado (uma linha, sombra leve) e com a logo da igreja.
Projeto independente dos outros deste repositório.

Tudo roda no navegador: Whisper small para transcrever, WebCodecs (mediabunny) para gerar o MP4.
Sem servidor e sem chave de API. As logos da igreja ficam em `public/`. Os ajustes ficam salvos no aparelho.

    npm install && npm run dev    # testar
    npm test                      # testes
    npm run build                 # gera dist/, publicado como site estático no Render
