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

81 de 81 passam (72 de unidade e 9 com servidor real). Cobrem física, superfícies, pista, corrida, IA, protocolo, validação de entradas, controle de qualidade e salas: criação, código, anfitrião, largada sincronizada, queda com volta à mesma vaga, pacote inválido, 30 aceitos e o 31º recusado.

## Carga do multiplayer

Servidor e pilotos no mesmo computador, com rede simulada. Os pilotos são guiados pela IA e largam numa corrida real.

| Pilotos | Rede (latência / variação / perda) | Tick | ms por tick | CPU | Memória | Saída do servidor | Posição dos outros, erro P95 | Diferença na largada |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 40 / 10 / 0,5% | 60 Hz | 1,26 | 10% | 291 MB | 5 KB/s | sem dado útil | 0 ms |
| 5 | 40 / 10 / 0,5% | 60 Hz | 1,41 | 9% | 103 MB | 22 KB/s | 4 cm | 11 ms |
| 10 | 40 / 10 / 0,5% | 60 Hz | 0,95 | 9% | 129 MB | 71 KB/s | 6 cm | 13 ms |
| 20 | 40 / 10 / 0,5% | 60 Hz | 1,50 | 13% | 122 MB | 251 KB/s | 8 cm | 14 ms |
| 30 | sem atraso | 60 Hz | 1,34 | 13% | 137 MB | 541 KB/s | 5 cm | 19 ms |
| 30 | 100 / 25 / 2% | 60 Hz | 1,85 | 18% | 135 MB | 540 KB/s | 17 cm | 11 ms |
| 30, em Paris | 100 / 25 / 2% | 60 Hz | 0,97 | 12% | 123 MB | 541 KB/s | 22 cm | 9 ms |

CPU é a fração de um núcleo. Cada piloto recebe cerca de 18 KB/s com 30 na pista. Nas duas rodadas de 30, todos ficaram conectados, todos viram todos e nenhum tick estourou o tempo.

### O que estes números não provam

- Nas rodadas de 30, 6 pilotos usam o cliente completo do jogo e 24 são leves: mandam os mesmos pacotes, mas sem predição local. Com 30 clientes completos, este computador não dá conta de simular todos.
- Pela internet houve só um teste curto no Render grátis: um navegador e 3 robôs, todos do mesmo computador, com cerca de 150 ms de resposta na Virgínia e 225 ms na região padrão. Nada foi medido com vários computadores.
- As corridas de carga duram 16 segundos. Não houve teste de horas seguidas.
- A perda é simulada como atraso de retransmissão, como acontece no TCP.

### Efeito do calor

Este computador perde velocidade ao esquentar. Rodadas feitas com ele de 2 a 7 vezes mais lento foram repetidas a frio, e a tabela traz as repetidas. No pior caso, com 30 pilotos, o servidor caiu para 42 Hz. `node scripts/cpu.mjs` mostra a velocidade do momento: aqui, 27 é o normal.

Isso revelou um defeito real, já corrigido: um cliente lento refazia a predição a cada pacote atrasado e nunca se recuperava. Agora refaz no máximo uma vez por quadro.

## Desempenho gráfico

| Situação | Resultado |
| --- | --- |
| 30 carros, 1280×720, qualidade média, máquina fria | 60 FPS (16,7 ms; P95 17,9 ms), sem corte automático |
| 30 carros, 1426×1239, máquina quente | cerca de 30 a 36 FPS, já no corte máximo |
| 6 carros, 1024×768, qualidade média, logo após a largada | Serra Branca 9,8 ms, Paris 9,0 ms, deserto 8,7 ms por quadro |
| 6 carros, 1280×720 | baixa 8,7 ms, média 10,8 ms, alta 16,9 ms por quadro |

A segunda linha foi medida antes de limitar o número de carros com modelo detalhado, e não foi repetida. O ganho desse limite não foi isolado.

O primeiro carregamento leva cerca de 12 s, porque o navegador compila os efeitos. Os seguintes levam cerca de 2 s. O download tem cerca de 2 MB comprimidos.

## Verificado no navegador

Menu, corrida solo, contra o relógio, contra a IA, resultado, replay, reinício, configurações, criação de sala, lobby, corrida com robôs, queda e reconexão, duas pistas, céu limpo, nevasca e entardecer. Sem erros no console.

## Não verificado

- Gamepad físico e qualidade do som de ouvido.
- Imagem Docker: o Docker estava desligado.
- Firefox, Safari, Windows, celulares e outras placas de vídeo.
- Tempo nublado na versão final.
