# Arquitetura e decisões

```
shared/   simulação usada nos dois lados: pista, veículo, corrida, IA, protocolo
server/   Node + Colyseus: salas, validação, autoridade da corrida
src/      cliente: core (laço, câmeras, entrada, replay), graphics, environments,
          vehicles, gameplay (sessão local), multiplayer, audio, ui
tests/    unit, multiplayer (servidor real), performance (carga)
```

## Decisões

- **Uma simulação só.** `RaceSim` roda no servidor como autoridade e no navegador no modo sozinho. O que se testa em um vale para o outro.
- **Passo fixo de 60 Hz** com interpolação entre passos na tela. Suspensão e pneu são modelo próprio por roda; o Rapier resolve as colisões.
- **Pista por semente.** Cliente e servidor geram o mesmo terreno; nada de mapa trafega na rede. As alturas são quantizadas para evitar diferença entre máquinas.
- **Servidor autoritativo.** O cliente envia só pedais e direção. O servidor consome no máximo uma entrada por tick, então acelerar o relógio não dá velocidade. Checkpoints só valem em ordem.
- **Predição e reconciliação.** O próprio carro responde na hora; ao chegar o estado do servidor, as entradas pendentes são reaplicadas e o erro é diluído na imagem.
- **Carros dos outros.** Longe, interpolação no passado. Perto (menos de 55 m), projeção para o presente, para o contato ser justo.
- **Contato entre carros.** Além da colisão rígida do Rapier, `shared/contact.ts` aplica uma força que cresce com o quanto as latarias se apertam e amortece a separação, com atrito lateral. O amassado, os riscos e as faíscas são só visuais, calculados em cada tela.
- **Cenários.** Cada pista tem um tema que troca pisos, cores, vegetação e clima. As cinco faixas de piso são as mesmas no protocolo; muda o que cada uma significa. Prédios e monumentos são sólidos na simulação.
- **Ciclo da corrida.** `shared/lifecycle.ts` lista as etapas da sala (espera, contagem, corrida, chegada, resultado, cancelada, retorno) e as passagens permitidas. Só o servidor muda de etapa, e cada uma tem prazo; por isso nenhuma sala fica presa numa prova encerrada.
- **Queda e retorno.** A vaga fica guardada por 60 s. O carro freia, sai do caminho e volta com volta, checkpoint e tempo. O comando da sala é emprestado a outro piloto e devolvido no retorno.
- **Prévia da pista.** `trackLoader.ts` gera a pista em segundo plano (Web Worker) e `presentation.ts` diz onde o carro posa em cada uma. O pedido mais recente vence: trocar rápido não deixa a pista errada na tela.
- **Monumentos e cidade.** `landmarks.ts` e `landmarksExtra.ts` constroem os volumes; `city.ts`, o mar, os cafés e a cidade até o horizonte. O que o carro alcança é sólido em `shared/landmarks.ts`; a cidade distante é só imagem.
- **Imagens dos cartões.** Fotografadas pelo próprio jogo em `dev/world.html` (função `card()`), gravadas em `public/tracks/`.
- **Uno Mille.** Geometria própria, gerada em `src/vehicles/uno*.ts` a partir de medidas públicas e de fotos usadas só para comparação; nenhum modelo de terceiros foi importado. `unoShape.ts` guarda o contorno e os recortes, e as demais partes (carroceria, rodas, escada, interior) saem dele. Física e colisores não mudaram.
- **Níveis de detalhe do carro.** Cerca de 228 mil triângulos na garagem, na cabine e no próprio carro em qualidade alta; 49 mil na corrida; 7 mil de longe. Nome, cor, número e danos são os mesmos nos três.
- **Garagem.** `showroom.ts` controla a câmera em volta do carro na escolha de veículo e na sala, sobre a pista escolhida.
- **Pistas prontas no servidor.** O build grava as pistas em `server/dist/tracks`, e o servidor só as lê. Sem os arquivos, ele gera na hora.
- **Banda.** 28 bytes por carro. Carros a menos de 160 m vão em todo envio; os demais, um a cada quatro.
- **WebSocket sobre TCP.** Escolhido pela compatibilidade. Custo: uma perda de pacote segura os seguintes por cerca de 200 ms.
- **Recursos por código.** Modelos, texturas e sons são gerados na carga. Só as cinco imagens dos cartões são arquivos (cerca de 130 KB). Por isso não há etapa de compressão de texturas (KTX2/Basis).
- **WebGL 2** em vez de WebGPU, pelo alcance em Chrome e Edge atuais.

## Recursos visuais

| Recurso | Onde | Alternativa leve |
| --- | --- | --- |
| Ruído procedural | terreno, neve, rochas, céu | menos níveis no perfil Baixo |
| Normal mapping | neve, carroceria, pneus | mantido |
| Rugosidade | todos os materiais | mantido |
| Oclusão ambiente | pós-processamento | 8 amostras no Médio, desligada no Baixo |
| Céu HDR | gerado por clima, usado como iluminação | mantido |
| Sombras suaves | 2 cascatas | mapa e alcance menores |
| Reflexo plano | só no lago, e só quando visível | desligado no Baixo |
| Dispersão subsuperficial | aproximação na neve e no gelo | mantido |
| Partículas | neve, torrões, gelo, poeira, fumaça, impacto | de 3600 para 500 |
| Luz volumétrica | sol, neblina e faróis | desligada no Baixo |
| Ar quente | deserto, no horizonte | desligado no Baixo |
| Desfoque de movimento | por velocidade, ajustável | desligado no Baixo |
| Correção de cor | por clima | mantido |

O ajuste automático reduz primeiro a resolução e depois os efeitos, e devolve a qualidade devagar. Se os quadros ficam presos num valor regular, ele entende que é limite do monitor e não piora a imagem à toa.
