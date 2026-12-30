# Publicação e atualização

O jogo tem duas partes independentes: o **cliente estático** (`dist/`) e o **servidor** Node. O cliente sozinho já entrega os modos sem rede.

## 1. Cliente

```bash
npm run build
```

Os caminhos são relativos, então a mesma pasta serve para qualquer opção:

| Serviço | Como | Limites consultados em dez/2026 |
| --- | --- | --- |
| Cloudflare Pages | Painel, Workers & Pages, enviar a pasta `dist` | 25 MiB por arquivo, 20 mil arquivos |
| GitHub Pages | Publicar o conteúdo de `dist` | 1 GB de site, 100 GB/mês (limite flexível) |
| itch.io | Compactar o **conteúdo** de `dist` e enviar como jogo HTML | 1.000 arquivos, 500 MB no total, 200 MB por arquivo |

No itch.io, ative a opção de tela cheia e use uma janela de pelo menos 1280×720.

### Automático pelo GitHub

- `.github/workflows/site.yml` publica o site no GitHub Pages a cada envio para `main`. Em Settings, Pages, a origem precisa ser "GitHub Actions".
- `render.yaml` cria o servidor no Render: New, Blueprint, e escolha o repositório.
- Depois, ponha o endereço `wss://` do Render em `public/config.json` e envie de novo.

## 2. Endereço do servidor

Edite `config.json` dentro da pasta publicada (ou `public/config.json` antes de gerar). **Não é preciso recompilar.**

```json
{ "serverUrl": "wss://seu-servidor.exemplo" }
```

Páginas em HTTPS só aceitam `wss://`. Vazio, o jogo procura a porta 2567 no mesmo endereço da página. Cada pessoa também pode informar outro servidor em Configurações.

## 3. Servidor

```bash
npm ci
npm run build:server
npm run start -w server
```

Variáveis em `.env.example`. Para carregar de um arquivo: `node --env-file=.env server/dist/index.js`. Há também um `Dockerfile` na raiz. `GET /health` serve para verificação de atividade.

Fora de plataformas que já dão HTTPS, coloque um proxy na frente. Exemplo de Caddyfile, com certificado automático:

```
rally.seu-dominio.exemplo {
  reverse_proxy 127.0.0.1:2567
}
```

## 4. Onde hospedar o servidor

O fator que limita é a **banda**. Uma sala com 30 pilotos envia cerca de 540 KB/s, ou 1,9 GB por hora. Veja `testes.md`.

| Opção | Recursos | Banda | Suspensão | Serve para |
| --- | --- | --- | --- | --- |
| Render, plano grátis | 0,1 CPU, 512 MB | 5 GB/mês; depois suspende ou cobra US$ 0,15/GB | após 15 min sem tráfego; volta em cerca de 1 min | testar com poucos amigos |
| Oracle Always Free, Arm | até 2 OCPU, 12 GB | 10 TB/mês | não dorme, mas máquina ociosa pode ser recolhida | 30 pilotos, em tese |
| Oracle Always Free, AMD | 1/8 OCPU, 1 GB | até 50 Mbps | igual | salas pequenas |
| Seu computador com túnel | o que você tiver | a do seu plano | quando desligar | uma noite com amigos |

- **Render:** 5 GB acabam em cerca de 2 horas e meia de sala cheia, e 30 pilotos usaram de 13% a 18% de um núcleo do M2, acima de 0,1 CPU. Não conte com 30 ali.
- **Oracle:** é a melhor opção sem custo no papel. Confirme no cadastro as exigências e se há máquina livre na sua região.
- **Menor custo com previsibilidade:** uma VPS pequena com 1 vCPU dedicada, 1 GB de memória e pelo menos 1 TB de tráfego, na região dos jogadores. Confira o preço no provedor.

**Nenhuma dessas hospedagens foi testada com este servidor.** As cargas foram medidas num computador local. Antes de prometer 30 pilotos, rode a carga contra a máquina escolhida.

O estado das salas vive na memória de um processo. Reiniciar o servidor encerra as corridas, e não há divisão entre várias máquinas.

## 5. Atualizar

1. `npm test` e depois `npm run build` e `npm run build:server`.
2. Se mudou algo em `shared/` que afete física, pista ou pacotes, aumente `PROTOCOL_VERSION` em `shared/config.ts`. Versões diferentes são recusadas com aviso para recarregar.
3. Publique **primeiro o servidor**, sem corridas em andamento (`/rooms` mostra as públicas), e logo depois o cliente.
4. Preserve o `config.json` já publicado.
5. Para voltar atrás, republique a versão anterior das duas partes.
