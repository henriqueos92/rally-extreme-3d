# Rally Extreme 3D

Rali na neve de Uno com escada no teto, no navegador. Sozinho, contra a IA, contra o relógio ou com até 30 pilotos por sala.

## Rodar no computador

Precisa do Node 22 ou mais novo.

```bash
npm install
npm run dev
npm run dev:server
```

Rode os dois últimos em terminais separados. O jogo abre em `http://localhost:5173`; o servidor multijogador fica na porta 2567. Sem servidor, o modo sozinho funciona normalmente.

## Controles

| Ação | Teclado | Gamepad |
| --- | --- | --- |
| Acelerar / frear e ré | W ou ↑ / S ou ↓ | RT / LT |
| Direção | A, D ou ←, → | Analógico esquerdo |
| Freio de mão | Espaço | A |
| Câmera | C | Y |
| Voltar à pista | R | B |
| Olhar para trás | B | LB |
| Pausa | Esc | Start |

As teclas podem ser trocadas em Configurações.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run build` | Gera o cliente estático em `dist/` |
| `npm run build:server` | Gera o servidor em `server/dist/` |
| `npm run start -w server` | Inicia o servidor gerado |
| `npm test` | Testes automáticos (física, pista, corrida, protocolo, salas) |
| `npm run test:load -- 30 20 40 10 0.5` | Carga: jogadores, segundos, latência (ms), variação (ms), perda (%) |

## Documentos

- [Arquitetura e decisões](docs/arquitetura.md)
- [Publicação e atualização](docs/publicacao.md)
- [Testes e desempenho](docs/testes.md)
