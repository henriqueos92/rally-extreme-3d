# Testes e desempenho

Medições de 30/12/2026 num MacBook Air M2 (8 GB, sem ventoinha), com Node 24.

## Como rodar

```bash
npm test
```

```bash
npx tsx tests/performance/load.ts 30 16 100 25 2
```

Argumentos da carga: pilotos, segundos, latência de ida e volta (ms), variação (ms) e perda (%).

Para pôr robôs numa sala aberta: `npx tsx scripts/bots.ts CODIGO 5`.

## Testes automáticos

132 de 132 passam (119 de unidade e 13 com servidor real). Cobrem física, superfícies, pista, corrida, IA, protocolo, validação de entradas, controle de qualidade e salas: criação, código, anfitrião, largada sincronizada, queda com volta à mesma vaga, anfitrião que cai e recupera o comando, abandono por prazo, fim automático, encerramento antecipado sem pontos, pacote inválido, 30 aceitos e o 31º recusado. Em cada pista, conferem também se nada sólido invade o leito, se o carro da prévia fica em lugar livre e se a pista não encosta no mar nem no rio.

Numa rodada em paralelo, um teste falhou com "fetch failed" ao entrar na sala. Não se repetiu em duas execuções seguintes nem em 96 pedidos com pausa de 5 s. A suspeita é conexão ociosa fechada no instante do reuso: o servidor passou a mantê-la por 75 s e o jogo tenta de novo uma vez.

## Modelo do Uno Mille

`tests/unit/uno.test.ts` confere, nos três níveis de detalhe: nenhum vértice inválido, medidas do carro real, simetria, rodas com o raio e a posição da física, escada acima do teto e limite de triângulos.

Conferido no jogo: garagem nas cinco pistas, botões de câmera, arrastar e zoom, celular (375×812), nevasca com limpadores, tempestade de areia, batida de frente, salto, cabine e sala com 12 pilotos de carros e cores diferentes. Os 11 clientes de teste viram os mesmos nomes, cores e modelos.

A batida mostrou um defeito antigo: um carro da IA reposicionado em movimento dividia por zero e ficava com direção inválida. Corrigido em `shared/ai.ts`, com teste.

Imagens nos mesmos ângulos: `docs/uno/antes.webp` e `depois.webp`, `antes-detalhes.webp` e `depois-detalhes.webp`.

| 30 carros, 1024×768, qualidade média | Modelo anterior | Modelo novo |
| --- | --- | --- |
| Paris | 13,9 ms (P95 16,4) | 10,9 a 11,3 ms (P95 11,6 a 13,1) |
| Roma | 12,1 ms (P95 13,5) | 10,6 a 10,8 ms (P95 12,2 a 12,3) |
| Deserto com tempestade de areia | 11,1 ms (P95 12,3) | 10,2 a 11,7 ms (P95 11,7 a 12,5) |

Duas medições por pista. Em Paris a máquina estava fria antes e depois; na segunda rodada de Roma e deserto ela começou fria e terminou carregada. No deserto a diferença fica dentro da variação.

Carga com 30 pilotos, 80 ms de latência, 20 ms de variação e 1% de perda: 60 Hz, 2,1 ms por tick, erro P95 da posição dos outros de 0,16 m.

## Carga do multiplayer

Servidor e pilotos no mesmo computador, com rede simulada. Os pilotos são guiados pela IA e largam numa corrida real.

| Pilotos | Rede (latência / variação / perda) | Tick | ms por tick | CPU | Memória | Saída do servidor | Posição dos outros, erro P95 | Diferença na largada |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 40 / 10 / 0,5% | 60 Hz | 1,20 | 10% | 414 MB | 5 KB/s | sem dado útil | 0 ms |
| 5 | 40 / 10 / 0,5% | 60 Hz | 1,17 | 10% | 161 MB | 22 KB/s | 4 cm | 6 ms |
| 10 | 40 / 10 / 0,5% | 60 Hz | 1,19 | 12% | 122 MB | 71 KB/s | 5 cm | 15 ms |
| 20 | 40 / 10 / 0,5% | 60 Hz | 1,04 | 11% | 164 MB | 253 KB/s | 9 cm | 13 ms |
| 30 | 100 / 25 / 2% | 60 Hz | 1,09 | 12% | 133 MB | 540 KB/s | 15 cm | 12 ms |

Rodadas em Roma, a pista com mais construções. A memória da primeira linha inclui a geração da pista na hora; o servidor publicado lê as pistas prontas.

CPU é a fração de um núcleo. Cada piloto recebe cerca de 18 KB/s com 30 na pista. Com 30, todos ficaram conectados, todos viram todos e nenhum tick estourou o tempo.

### O que estes números não provam

- Nas rodadas de 30, 6 pilotos usam o cliente completo do jogo e 24 são leves: mandam os mesmos pacotes, mas sem predição local. Com 30 clientes completos, este computador não dá conta de simular todos.
- Pela internet houve só um teste curto no Render grátis: um navegador e 3 robôs, todos do mesmo computador, com cerca de 150 ms de resposta na Virgínia e 225 ms na região padrão. Nada foi medido com vários computadores.
- As rodadas da tabela duram 14 segundos. Não houve teste de horas seguidas.
- A perda é simulada como atraso de retransmissão, como acontece no TCP.

### Prova inteira com 30 e quedas de conexão

`TRACK=vale-do-gelo DROPS=4 FINISH=1 npx tsx tests/performance/load.ts 30 140 40 10 0.5`

12 dos 30 pilotos tiveram a conexão derrubada no meio da corrida. Os 12 voltaram sozinhos à própria vaga, ninguém foi perdido, e a sala passou por todas as etapas sem ajuda: contagem, corrida, chegada, resultado e espera da próxima prova. O servidor ficou em 60 Hz, com 3,3 ms por tick e a máquina quente. Houve um tranco único de 135 ms, de causa não isolada.

Nesse teste o prazo após o vencedor foi encurtado de 90 para 20 s, e só 5 chegaram a tempo. Na simulação da mesma prova sem rede, os 30 chegaram: o último, 68 s depois do primeiro.

### Efeito do calor

Este computador perde velocidade ao esquentar. Rodadas feitas com ele de 2 a 7 vezes mais lento foram repetidas a frio, e a tabela traz as repetidas. No pior caso, com 30 pilotos, o servidor caiu para 42 Hz. `node scripts/cpu.mjs` mostra a velocidade do momento: aqui, 27 é o normal.

Isso revelou um defeito real, já corrigido: um cliente lento refazia a predição a cada pacote atrasado e nunca se recuperava. Agora refaz no máximo uma vez por quadro.

## Desempenho gráfico

| Situação | Resultado |
| --- | --- |
| 30 carros, 1280×720, qualidade média, máquina fria | 60 FPS (16,7 ms; P95 17,9 ms), sem corte automático |
| 30 carros, 1426×1239, máquina quente | cerca de 30 a 36 FPS, já no corte máximo |
| 30 carros, 1024×768, qualidade média, logo após a largada, máquina fria | Paris 13,9 ms (P95 16,4), Roma 12,1 ms (P95 13,5), deserto com tempestade de areia 11,1 ms (P95 12,3) |
| 13 carros, mesma situação | Paris 10,7 ms, Roma 11,1 ms, deserto 10,8 ms |
| 30 carros no deserto, máquina quente | 45 ms por quadro |
| 6 carros, 1280×720 | baixa 8,7 ms, média 10,8 ms, alta 16,9 ms por quadro |

A segunda linha foi medida antes de limitar o número de carros com modelo detalhado, e não foi repetida. O ganho desse limite não foi isolado.

O primeiro carregamento leva cerca de 12 s, porque o navegador compila os efeitos. Os seguintes levam cerca de 2 s. O download tem cerca de 2 MB comprimidos.

## Verificado no navegador

Menu, corrida solo, contra o relógio, contra a IA, resultado, replay, reinício, configurações, criação de sala, lobby, corrida com robôs, queda e reconexão, as cinco pistas, céu limpo, nevasca, tempestade de areia e entardecer.

Sequência completa numa sala com 3 robôs: trocar entre as pistas, largar no deserto, recarregar a página e voltar como anfitrião, encerrar com confirmação, escolher o Vale do Gelo, correr até o fim (vencedor, tempos e DNF na tela), trocar para Roma e largar de novo. A prévia acompanhou a pista em todas as trocas, em 2,4 a 10 s no modo de desenvolvimento.

## Não verificado

- Gamepad físico e qualidade do som de ouvido.
- Imagem Docker: o Docker estava desligado.
- Firefox, Safari, Windows, celulares e outras placas de vídeo.
- Tempo nublado na versão final.
- Sons novos (água, cidade, areia, freada): conferidos só pelos níveis de volume; ninguém ouviu.
