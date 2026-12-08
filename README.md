# StoopON!

Jogo multiplayer de Stop / Adedonha feito para rodar direto na rede local (LAN), sem precisar de servidor externo, conta ou banco de dados. Um computador sobe o servidor Node.js e o resto do pessoal entra pelo navegador — no PC ou no celular — usando o IP local.

## Como rodar

Requisitos: **Node.js 20+** e todos os aparelhos na mesma rede Wi-Fi ou cabo.

### Windows
Dê duplo clique em `iniciar-windows.bat`. O script confere a versão do Node, instala as dependências na primeira vez, sobe o servidor em outra janela e abre `http://127.0.0.1:3000` automaticamente.

### Linux / macOS / terminal
```bash
npm install
npm start
```

O terminal vai mostrar o endereço local (ex.: `http://192.168.0.10:3000`) para passar aos outros jogadores. Dentro da sala também existe um botão para copiar o link de convite já pronto com IP, porta e sala.

Se a porta `3000` já estiver em uso, rode com outra porta:
```bash
PORT=3001 npm start
```
(No CMD do Windows: `set PORT=3001` antes de rodar o `.bat`.)

---

## Como funciona o jogo

O servidor centraliza todo o estado da partida em memória: sorteio das letras (sem repetir até fechar o alfabeto escolhido), validação de STOP, relógio da conferência e pontuação.

- **Salas na LAN:** crie uma sala pública ou clique em **Procurar salas** para entrar direto, sem precisar digitar código. Suporta até 50 jogadores por sala, com reserva de vaga por 45 segundos se alguém atualizar a página ou cair rápido.
- **Lobby configurável:** o anfitrião escolhe rodadas (1 a 20), tempo (30s a 180s), limite de jogadores, letras ativas, regras de palavras compostas/repetidas e até 16 categorias (a partida sorteia 12 quando há mais que isso). Também há 4 pacotes prontos de categorias (*Clássico*, *Diversão*, *Cultura Pop* e *Tech & Games*).
- **Rodada:** todos preenchem juntos. `Enter` pula para o próximo campo vazio e `Ctrl + Enter` dispara o `STOP!` assim que tudo estiver preenchido. A barra lateral mostra o progresso de cada jogador em tempo real.
- **Conferência sincronizada:** as respostas são avaliadas uma categoria por vez, com o mesmo cronômetro para a sala inteira (10s a 30s conforme a quantidade de jogadores). Quem terminar antes clica em **Avançar**; quando todos ficarem prontos, o jogo passa para o próximo tema na hora.
- **Pontuação:** `10` pontos para resposta válida exclusiva, `5` para válida repetida e `0` para inválida ou vazia. Ao final, além do pódio e dos destaques da partida, o anfitrião pode iniciar revanche ou **Voltar ao lobby** mantendo a galera na sala.

### Modos de jogo

1. **Clássico** — regras tradicionais de Stop, ideal para partidas rápidas ou salas grandes.
2. **Sobrecarga** — adiciona três mecânicas validadas no servidor a cada rodada:
   - **Categoria Dourada (2x):** um tema sorteado vale o dobro (`20` pts exclusiva / `10` pts repetida).
   - **Mutador de rodada:** *Palavra Longa* (7+ letras dá `+3` pts), *Curto e Grosso* (máximo de 6 letras), *Letra Banida* (uma letra secundária proibida na rodada) ou *Tudo ou Nada* (`-3` pts por campo vazio ou inválido, sem ficar negativo na rodada).
   - **Pânico Pós-STOP:** quem completar tudo e apertar `STOP!` dispara uma contagem final de até 10 segundos para os outros tentarem salvar o que falta. Se todas as respostas de quem apertou STOP passarem na conferência, ele ganha `+5` pts extras.

---

## Scripts

```bash
npm start      # Sobe o servidor em 0.0.0.0:3000
npm run dev    # Sobe com node --watch
npm run check  # Verifica sintaxe JS do servidor, cliente e módulos lib/
npm test       # Roda a suíte de testes (node:test)
```

---

## Estrutura

```text
├── server.js                  # Express + Socket.IO, estado das salas e regras
├── lib/
│   ├── review-timer.js        # Relógio compartilhado da fase de conferência
│   └── overdrive.js           # Regras do modo Sobrecarga, mutadores e prêmios
├── public/
│   ├── index.html             # Entrada HTML e cache-busting
│   ├── client.js              # Interface, Socket.IO, validação ao vivo e áudio
│   ├── style.css              # Visual Sunset Game (desktop, mobile e scrollbars)
│   └── assets/                # Ícones SVG e 9 avatares PNG
├── tests/
│   ├── overdrive.test.js      # Regras do modo Sobrecarga e destaques
│   ├── review-timer.test.js   # Temporizador compartilhado da conferência
│   ├── source-contract.test.js# Contratos de servidor, cliente, CSS e launcher
│   └── client-ui.test.js      # Fluxos de interface em sandbox VM
├── iniciar-windows.bat        # Inicializador LAN no Windows
└── CHANGELOG.md
```

---

## Observações sobre rede local

- Os dados das salas ficam só na memória do processo Node.js; fechar o terminal encerra as partidas abertas.
- A busca de salas lista apenas as salas abertas no servidor ao qual o navegador está conectado (não faz varredura na rede inteira).
- Se outro celular ou PC não conseguir abrir o link pelo IP local, confira se o firewall do Windows está liberando o Node.js na rede privada e se o roteador não está com isolamento de clientes ativado.
