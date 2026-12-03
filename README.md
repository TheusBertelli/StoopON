# StoopON! — multiplayer LAN e internet

Jogo de Stop / Adedonha em tempo real, feito com Node.js, Express e Socket.IO. Não exige cadastro ou banco de dados: as salas ficam na memória do servidor enquanto ele estiver ligado.

## Recursos implementados

- Criar sala e entrar por código de 5 caracteres.
- Até 50 jogadores por sala.
- Prévia da sala antes de entrar, com anfitrião, participantes, configurações e categorias.
- Lobby com lista de participantes, prévia de regras e painel central de configurações do anfitrião.
- Botão **COMEÇAR PARTIDA** em destaque; fica habilitado quando há pelo menos 2 jogadores conectados.
- Configuração pelo anfitrião de rodadas (1 a 20), tempo (30 a 180 segundos), letras K/W/Y, nomes compostos, repetição de palavras e até 12 categorias personalizadas.
- Indicador de conexão e mensagens claras quando o servidor não responde.
- Recuperação de sessão após recarregar a página ou perder brevemente a conexão; a vaga fica reservada por até 45 segundos.
- Sorteio de letras sem repetição até esgotar o alfabeto configurado.
- K, W e Y opcionais.
- Respostas simultâneas com salvamento em lote após pequenas pausas de digitação; o campo local não é substituído por atualizações remotas e espaços temporários são preservados.
- Encerramento global pelo primeiro jogador que completar todas as categorias e apertar STOP!, ou pelo cronômetro. O servidor também valida o preenchimento completo antes de aceitar STOP!.
- Conferência por categoria: aparecem todas as respostas preenchidas dos outros jogadores dentro da categoria atual, no mesmo painel. Cada resposta pode ser marcada como válida ou inválida. É necessário votar em todas as respostas da categoria antes de avançar; a navegação permite voltar e corrigir votos. Uma resposta é reprovada quando recebe mais votos de inválida do que de válida. Empate/ausência de votos mantém a resposta, desde que passe nas regras automáticas.
- Regras automáticas para campo vazio, letra inicial e repetição da mesma palavra em categorias diferentes (quando ativada).
- Pontuação: 10 para resposta válida única; 5 para resposta válida repetida na mesma categoria; 0 para inválida ou em branco.
- Resultado por rodada, ranking final e opção de começar outra partida.
- Atualizações leves de progresso, votos e chat: não é enviada a sala inteira a cada tecla ou voto.
- Animações curtas na troca de tela, letra sorteada, campos e categoria de votação; respeita a preferência do sistema por movimento reduzido.
- Interface responsiva para desktop e celular, com campos de resposta maiores e confortáveis em telas pequenas.

## Requisitos

- Node.js 20 ou superior.
- npm.
- A versão 1.1.1 não adiciona bibliotecas; se `node_modules` já existe da versão anterior, pode mantê-la e não precisa repetir `npm install`.
- Para jogar pela internet, um servidor acessível publicamente (Render ou equivalente).

## Executar localmente

1. Descompacte o projeto ou entre na pasta `stop-online`.
2. Instale as dependências:

   ```bash
   npm install
   ```

3. Inicie:

   ```bash
   npm start
   ```

4. No computador anfitrião, abra `http://localhost:3000`.
5. Para rodar as verificações locais do projeto, use `npm test` e `npm run check`.

### Jogar com amigos na mesma rede Wi-Fi/LAN

1. Todos devem estar conectados à mesma rede local.
2. Descubra o IPv4 do computador que está executando o servidor:
   - Windows: abra o Prompt de Comando e execute `ipconfig`; procure o endereço IPv4 do adaptador Wi-Fi/Ethernet.
   - macOS/Linux: use `ip addr` ou `ifconfig`.
3. Seus amigos abrem `http://SEU-IP:3000` no navegador, por exemplo `http://192.168.1.25:3000`.
4. Se o Windows Firewall perguntar, permita Node.js na rede privada. Se necessário, libere a porta TCP 3000 para a rede local.
5. O anfitrião cria uma sala e compartilha o endereço do servidor junto com o código.

**Importante:** todos precisam abrir o mesmo servidor. Na LAN, os convidados acessam o IP do computador anfitrião (por exemplo, `http://192.168.1.25:3000`); pela internet, todos usam a mesma URL do Render. Se um convidado abrir `http://localhost:3000` no próprio computador, estará acessando outro servidor e não encontrará a sala criada no computador do anfitrião.

### Entrar com prévia

1. Informe seu apelido e o código recebido.
2. Clique em **Prévia** para conferir o anfitrião, jogadores, rodadas, tempo e categorias.
3. Clique em **Entrar nesta sala**.
4. O anfitrião verá a lista de participantes atualizar automaticamente. Quando houver pelo menos 2 jogadores, o botão **Começar partida** será liberado.

O servidor precisa permanecer aberto no computador anfitrião durante a partida. Se o IP local mudar, os amigos precisarão usar o novo endereço.

## Publicar na internet com Render

### Opção A — GitHub + Render

1. Crie um repositório GitHub e envie todos os arquivos desta pasta.
2. No Render, escolha **New → Blueprint** e conecte o repositório; o arquivo `render.yaml` configura o serviço.
3. Aguarde a implantação e abra o endereço HTTPS gerado pelo Render.
4. Compartilhe esse endereço com seus amigos. O código da sala continua sendo criado dentro do jogo.
5. Ao atualizar de uma versão anterior, publique todos os arquivos e faça um hard refresh no navegador (`Ctrl+F5`). As salas ativas são encerradas ao reiniciar/reimplantar o servidor.

### Opção B — Web Service manual

- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/health`

O app usa a variável `PORT` disponibilizada pelo provedor. Não precisa configurar uma porta fixa.

## Regras de validação

O sistema verifica automaticamente se a resposta não está vazia, se começa com a letra sorteada e se não repete a mesma palavra em duas categorias do mesmo jogador quando essa regra está ativada. A validade semântica (por exemplo, se uma palavra realmente é um animal ou uma cidade) depende da votação dos jogadores, pois não há integração com um dicionário externo.

Na conferência, cada pessoa vê uma categoria por vez, com todas as respostas preenchidas pelos outros jogadores. Cada resposta precisa receber um voto **Válida** ou **Inválida** antes de avançar para a próxima categoria. É possível voltar para corrigir votos. Jogadores não votam nas próprias respostas. Jogadores não votam nas próprias respostas. Uma resposta precisa receber mais votos de inválida do que de válida para ser reprovada; empate ou ausência de votos mantém a resposta, se passou nas regras automáticas. A janela de conferência é calculada a partir do número de jogadores e categorias, com mínimo de 60 segundos e máximo de 15 minutos; a rodada também termina antes quando todos concluem.

## Limitações atuais

- As salas são armazenadas em memória. Reiniciar ou dormir o servidor encerra as salas ativas.
- Não há contas, persistência de ranking nem histórico permanente de partidas. A reconexão é recuperada por até 45 segundos enquanto o processo do servidor permanecer ativo.
- O cálculo de categoria (animal/cidade/etc.) é feito pela votação dos participantes, não por IA/dicionário.
- No Render Free, serviços web podem entrar em suspensão após 15 minutos sem tráfego; quando isso acontece, a primeira nova conexão pode levar cerca de um minuto para reativar o serviço. Consulte as limitações atuais do plano antes de usá-lo para uma partida importante.
- A versão 1.1.1 foi validada com verificações de sintaxe e 15 testes automatizados aprovados. Os testes cobrem salvamento em lote, conferência por categoria, votos individuais, bloqueio de avanço sem votação completa e bloqueio de STOP sem todas as categorias preenchidas. Ainda é necessário executar `npm install` no computador ou na hospedagem e fazer uma partida real entre navegadores para validar a rede ponta a ponta.

## Estrutura

```text
stop-online/
├── public/
│   ├── index.html
│   ├── style.css
│   └── client.js
├── server.js
├── tests/
│   ├── client-ui.test.js
│   └── source-contract.test.js
├── package.json
├── render.yaml
└── README.md
```


### Atualização 1.1.1

Esta atualização corrige o alinhamento do ícone de configurações, o espaço excedente abaixo da lista de jogadores, a expansão vertical dos resultados e o posicionamento/cores das respostas na votação. A legenda “DENUNCIAR” foi removida, mantendo o indicador de aprovação “VALIDADO!”.


### Atualização 1.2.0

Esta atualização troca os avatares por nove personagens PNG enviados para o projeto, padroniza os ícones decorativos com SVGs cartoonescos, ajusta a contenção dos controles do chat e adiciona animação de STOP e transições entre as fases. Os emojis foram mantidos nas figurinhas e mensagens do chat. As regras multiplayer permanecem inalteradas.
