# StoopON! — jogo multiplayer para rede local (LAN)

Jogo de Stop / Adedonha em tempo real, feito com Node.js, Express e Socket.IO. O computador de uma pessoa inicia o servidor local da partida; os outros dispositivos acessam esse mesmo computador pela rede Wi-Fi/Ethernet. Não exige cadastro, banco de dados ou servidor central na internet.

## Recursos implementados

- Criação de salas públicas no computador anfitrião.
- Botão **PROCURAR SALAS** para listar as salas abertas no servidor local acessado pelo navegador.
- Entrada direta em uma sala pública, sem digitar código e sem tela de prévia.
- Link de convite contendo o IP e a porta do anfitrião, com identificação automática da sala.
- Até 50 jogadores por sala.
- Lobby com lista de participantes e painel de configurações do anfitrião.
- Configuração pelo anfitrião de rodadas (1 a 20), tempo (30 a 180 segundos), letras K/W/Y, nomes compostos, repetição de palavras e categorias.
- Recuperação de sessão após recarregar a página ou perder brevemente a conexão; a vaga fica reservada por até 45 segundos.
- Sorteio de letras sem repetição até esgotar o alfabeto configurado.
- Respostas simultâneas com salvamento em lote após pequenas pausas de digitação.
- Encerramento da rodada pelo primeiro jogador que completar todas as categorias e apertar STOP!, ou pelo cronômetro. O servidor valida o preenchimento completo.
- Conferência sincronizada por categoria: cada tema tem um cronômetro único compartilhado e todos avançam juntos, além de votação de respostas, validação automática e pontuação.
- Resultado por rodada, ranking final, revanche e chat em tempo real.
- Interface responsiva para desktop e celular, com animações que respeitam a preferência do sistema por movimento reduzido.
- Chat reorganizado em cabeçalho, mensagens com avatar/horário/balões e rodapé fixo; a lista rola internamente sem expandir o painel e sem marca d’água no fundo.
- Roleta de letras sincronizada com a letra sorteada pelo servidor, com indicação visual clara do resultado.
- Guia **COMO JOGAR** com etapas da partida, pontuação e explicação das configurações atuais, incluindo orientações específicas para o anfitrião.

## Requisitos

- Node.js 20 ou superior.
- npm.
- Dispositivos conectados à mesma rede local (LAN/Wi-Fi), sem isolamento de clientes ativado no roteador.

## Iniciar o servidor local

1. Descompacte o projeto.
2. No Windows, dê duplo clique em `iniciar-windows.bat`. O inicializador verifica o Node.js 20+, instala as dependências quando necessário, inicia o servidor em uma janela separada, aguarda o health-check e abre o jogo automaticamente em `http://127.0.0.1:3000`.
3. Em macOS/Linux (ou para iniciar manualmente), abra o terminal na pasta do projeto e execute:

   ```bash
   npm install
   npm start
   ```

   Depois, abra `http://127.0.0.1:3000` no computador anfitrião.

O servidor escuta explicitamente em `0.0.0.0` (todas as interfaces IPv4). Assim, o mesmo processo atende tanto `http://127.0.0.1:3000` no computador anfitrião quanto o IP IPv4 LAN exibido no terminal para os outros dispositivos. O inicializador verifica a versão ativa e avisa quando uma instância antiga ainda ocupa a porta. Se a porta 3000 já estiver ocupada, feche a outra instância ou inicie definindo `PORT=3001` (no Windows CMD: `set PORT=3001` antes de executar o `.bat`).

## Jogar com amigos pela LAN

1. Todos os dispositivos devem estar conectados à mesma rede Wi-Fi/Ethernet.
2. O anfitrião inicia o StoopON! no próprio computador e cria uma sala.
3. Dentro da sala, clique no botão de compartilhar. O jogo copia um link com o IP local e a porta do anfitrião, além do identificador da sala.
4. Envie esse link aos amigos. Ao abri-lo, eles informam o apelido e entram diretamente na sala convidada.
5. Para procurar outras salas abertas no mesmo servidor, abra a página principal desse anfitrião e clique em **PROCURAR SALAS**.

**Importante sobre a descoberta de salas:** a lista pública mostra as salas criadas no servidor local ao qual o navegador está conectado. Navegadores comuns não podem varrer ou descobrir automaticamente todos os computadores da rede por broadcast. Por isso, para acessar as salas de outro anfitrião, primeiro é necessário abrir o endereço LAN desse computador ou receber um link compartilhado por ele. Não há servidor central na internet.

O acesso local no próprio computador não exige regra de firewall: use `http://127.0.0.1:3000`. Para que outros dispositivos recebam conexões pela LAN, o sistema operacional, antivírus e roteador ainda precisam permitir conexões entre os dispositivos. Nenhum aplicativo web consegue contornar com segurança um bloqueio de entrada aplicado pelo firewall; quando o Windows exibir uma solicitação de rede para o Node.js, ela precisa ser autorizada para jogar entre computadores. Todos precisam abrir o endereço LAN do anfitrião; `localhost` em outro dispositivo aponta para o próprio dispositivo, não para o anfitrião.

## Testes e verificações

```bash
npm test
npm run check
```

## Regras de validação

O servidor verifica se a resposta não está vazia, se começa com a letra sorteada e se não repete a mesma palavra em duas categorias do mesmo jogador quando essa regra está ativada. A validade semântica (por exemplo, se uma palavra realmente é um animal ou uma cidade) depende da votação dos participantes, pois não há integração com dicionário externo.

Na conferência, todos os jogadores veem exatamente a mesma categoria ao mesmo tempo. Cada tema possui um cronômetro único da sala, controlado pelo servidor (tempo ajustado à quantidade de participantes, com mínimo de 10 e máximo de 30 segundos; o jogador pode clicar em AVANÇAR depois de votar em todas as respostas, e a sala avança imediatamente quando todos estiverem prontos). Os jogadores podem validar ou invalidar as respostas durante esse intervalo; quem terminar antes aguarda, sem voltar manualmente; quem terminar pode marcar AVANÇAR e aguardar os demais Quando o tempo termina, o servidor troca a categoria para todos simultaneamente e inicia o mesmo intervalo para o próximo tema. Após o tempo do último tema, a conferência termina e os resultados são calculados para todos. Votos tardios ou referentes a outra categoria são recusados. Jogadores não votam nas próprias respostas. Uma resposta é reprovada quando recebe mais votos de inválida do que de válida; empate ou ausência de votos mantém a resposta, desde que passe nas regras automáticas.

## Limitações atuais

- As salas ficam na memória do processo anfitrião. Encerrar ou reiniciar o servidor encerra as salas ativas.
- A busca de salas é restrita ao servidor LAN aberto no endereço atual; não faz descoberta automática de outros computadores na rede.
- Não há contas, persistência de ranking ou histórico permanente de partidas.
- A reconexão recupera a vaga por até 45 segundos, desde que o processo do anfitrião permaneça ativo.
- O anfitrião precisa manter o computador ligado, o servidor aberto e conectado à rede durante a partida.

## Estrutura

```text
stoop-online-local-main/
├── public/
│   ├── assets/
│   ├── index.html
│   ├── style.css
│   └── client.js
├── server.js
├── lib/
│   └── review-timer.js
├── tests/
├── package.json
├── iniciar-windows.bat
└── README.md
```


## Acessibilidade e uso em celulares (1.7.0)

No cabeçalho do chat há controles **A−**, **A** e **A+** para diminuir, restaurar ou aumentar o tamanho da fonte. Os tamanhos disponíveis são 12, 14, 16 e 18 px, e a preferência fica salva neste navegador.

Em celulares, a interface reorganiza o tabuleiro em uma coluna, mostra os jogadores em uma faixa horizontal, amplia os campos de resposta e os alvos de toque e mantém o chat em uma área própria com rolagem interna. A barra principal de ação acompanha a rolagem da página.

### Correção de layout da versão 1.7.1
A tela da sala não é mais centralizada verticalmente quando o conteúdo excede a altura disponível. Em desktops, o tabuleiro ocupa a altura útil da janela; o painel central pode rolar internamente e o chat mantém cabeçalho, mensagens e rodapé em faixas separadas, sem aumentar a altura da página.
